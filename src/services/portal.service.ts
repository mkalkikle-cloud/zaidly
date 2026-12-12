/**
 * Customer portal (T31): a customer logs in on the website with a phone number and a password
 * given by the office, and sees ONLY their own cars, balances and account statement.
 * Separate tables, cookie and sessions from staff (a customer session can never reach the staff app).
 */
import { randomInt } from 'node:crypto';
import { verify } from '@node-rs/argon2';
import { prisma } from '@/lib/db';
import { newId, newToken } from '@/lib/ids';
import { sha256 } from '@/lib/crypto';
import { AppError, Errors } from '@/lib/errors';
import { audit } from './audit.service';
import { requirePermission, type Actor } from './actor';
import { hashPassword } from './auth.service';
import { buildCustomerStatement, customerTotals } from './customers.service';
import { rateLimit } from './tracking.service';
import { rateForDate } from './settings.service';
import { dec } from '@/domain/money';
import { fromDbDate, todayTripoli } from '@/domain/dates';
import { daysUntilArrival } from '@/domain/order-calc';

export const PORTAL_COOKIE = 'zl_customer';
export const PORTAL_SESSION_DAYS = 30;
export const PORTAL_LOCKOUT_THRESHOLD = 5;
export const PORTAL_LOCKOUT_MINUTES = 15;

/** Canonical login phone: Libyan numbers as 09XXXXXXXX; other numbers as digits only. */
export function normalizeLoginPhone(raw: string): string {
  let p = (raw ?? '').replace(/\D/g, '');
  if (p.startsWith('00')) p = p.slice(2);
  if (/^2189\d{8}$/.test(p)) p = `0${p.slice(3)}`;
  else if (/^9\d{8}$/.test(p)) p = `0${p}`;
  return p;
}

export function portalPasswordError(pw: string): string | null {
  if (pw.length < 8) return 'كلمة السر لازم تكون 8 أحرف أو أرقام على الأقل.';
  if (pw.length > 128) return 'كلمة السر طويلة جداً.';
  return null;
}

/** 8 random digits — easy to read over the phone; protected by lockout and rate limits. */
export function generatePortalPassword(): string {
  return Array.from({ length: 8 }, () => randomInt(0, 10)).join('');
}

// ─────────────── staff side ───────────────

export async function getPortalAccess(actor: Actor, customerId: string) {
  requirePermission(actor, 'WEBSITE', 'view');
  const a = await prisma.customerAccount.findUnique({ where: { customerId }, select: { loginPhone: true, isActive: true, lastLoginAt: true, passwordSetAt: true, version: true } });
  return a;
}

/** Create the account or reset its password. Returns the new password once (it is never stored in clear). */
export async function setPortalAccess(actor: Actor, customerId: string, input: { phone: string; password?: string | null }) {
  requirePermission(actor, 'WEBSITE', 'edit');
  const loginPhone = normalizeLoginPhone(input.phone);
  if (!/^\d{9,15}$/.test(loginPhone)) throw Errors.validation('رقم الهاتف غير صالح.');
  const password = input.password?.trim() || generatePortalPassword();
  const perr = portalPasswordError(password);
  if (perr) throw Errors.validation(perr);
  const passwordHash = await hashPassword(password);
  return prisma.$transaction(async (tx) => {
    const c = await tx.customer.findUnique({ where: { id: customerId } });
    if (!c || c.deletedAt) throw Errors.notFound('العميل');
    const taken = await tx.customerAccount.findUnique({ where: { loginPhone } });
    if (taken && taken.customerId !== customerId) throw Errors.validation('رقم الهاتف هذا مربوط بحساب عميل آخر في الموقع.');
    const existing = await tx.customerAccount.findUnique({ where: { customerId } });
    if (existing) {
      await tx.customerAccount.update({ where: { customerId }, data: { loginPhone, passwordHash, isActive: true, failedLoginCount: 0, lockedUntil: null, passwordSetAt: new Date(), version: { increment: 1 }, updatedById: actor.userId } });
      await tx.customerSession.updateMany({ where: { accountId: existing.id, revokedAt: null }, data: { revokedAt: new Date() } });
    } else {
      await tx.customerAccount.create({ data: { id: newId(), customerId, loginPhone, passwordHash, createdById: actor.userId, updatedById: actor.userId } });
    }
    await audit(tx, actor, {
      action: existing ? 'PASSWORD_RESET' : 'CREATE', module: 'WEBSITE', entityType: 'Customer', entityId: customerId,
      descriptionAr: `${existing ? 'إعادة تعيين كلمة سر' : 'إنشاء حساب'} العميل ${c.name} في الموقع (الهاتف ${loginPhone})`,
      after: { loginPhone, isActive: true },
    });
    return { loginPhone, password };
  });
}

export async function disablePortalAccess(actor: Actor, customerId: string) {
  requirePermission(actor, 'WEBSITE', 'edit');
  await prisma.$transaction(async (tx) => {
    const a = await tx.customerAccount.findUnique({ where: { customerId } });
    if (!a) throw Errors.notFound('حساب العميل في الموقع');
    await tx.customerAccount.update({ where: { customerId }, data: { isActive: false, version: { increment: 1 }, updatedById: actor.userId } });
    await tx.customerSession.updateMany({ where: { accountId: a.id, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit(tx, actor, { action: 'UPDATE', module: 'WEBSITE', entityType: 'Customer', entityId: customerId, descriptionAr: `إيقاف حساب العميل في الموقع (الهاتف ${a.loginPhone})`, before: { isActive: a.isActive }, after: { isActive: false } });
  });
}

// ─────────────── customer side ───────────────

const GENERIC = () => new AppError('INVALID_LOGIN', 'رقم الهاتف أو كلمة السر غير صحيحة.', 401);
let dummyHash: string | undefined;

export async function portalLogin(input: { phone: string; password: string; ip: string | null; userAgent: string | null }) {
  await rateLimit(`portal-ip:${input.ip ?? 'unknown'}`, 20, 15 * 60);
  const loginPhone = normalizeLoginPhone(input.phone);
  const a = loginPhone ? await prisma.customerAccount.findUnique({ where: { loginPhone }, include: { customer: { select: { deletedAt: true, isBlocked: true, name: true } } } }) : null;
  if (!a || !a.isActive || a.customer.deletedAt) {
    dummyHash ??= await hashPassword('timing-equalizer-1');
    await verify(dummyHash, input.password).catch(() => false);
    throw GENERIC();
  }
  if (a.lockedUntil && a.lockedUntil > new Date()) {
    throw new AppError('LOCKED', `الحساب مقفل مؤقتاً بعد محاولات خاطئة. حاول بعد ${Math.ceil((a.lockedUntil.getTime() - Date.now()) / 60000)} دقيقة أو كلم المكتب.`, 423);
  }
  const ok = await verify(a.passwordHash, input.password).catch(() => false);
  if (!ok) {
    const count = a.failedLoginCount + 1;
    const lock = count >= PORTAL_LOCKOUT_THRESHOLD;
    await prisma.customerAccount.update({ where: { id: a.id }, data: { failedLoginCount: lock ? 0 : count, lockedUntil: lock ? new Date(Date.now() + PORTAL_LOCKOUT_MINUTES * 60000) : a.lockedUntil } });
    if (lock) throw new AppError('LOCKED', `تم قفل الحساب ${PORTAL_LOCKOUT_MINUTES} دقيقة بعد ${PORTAL_LOCKOUT_THRESHOLD} محاولات خاطئة.`, 423);
    throw GENERIC();
  }
  const token = newToken();
  const expiresAt = new Date(Date.now() + PORTAL_SESSION_DAYS * 86400000);
  await prisma.$transaction([
    prisma.customerAccount.update({ where: { id: a.id }, data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() } }),
    prisma.customerSession.create({ data: { id: newId(), accountId: a.id, tokenHash: sha256(token), ip: input.ip, userAgent: input.userAgent?.slice(0, 300) ?? null, expiresAt } }),
  ]);
  return { token, expiresAt };
}

export interface PortalSession { sessionId: string; accountId: string; customerId: string }

export async function validatePortalSession(token: string | undefined | null): Promise<PortalSession | null> {
  if (!token || token.length > 100) return null;
  const s = await prisma.customerSession.findUnique({ where: { tokenHash: sha256(token) }, include: { account: { include: { customer: { select: { deletedAt: true } } } } } });
  if (!s || s.revokedAt || s.expiresAt.getTime() <= Date.now() || !s.account.isActive || s.account.customer.deletedAt) return null;
  if (Date.now() - s.lastSeenAt.getTime() > 5 * 60000) await prisma.customerSession.update({ where: { id: s.id }, data: { lastSeenAt: new Date() } });
  return { sessionId: s.id, accountId: s.accountId, customerId: s.account.customerId };
}

export async function portalLogout(token: string | undefined | null) {
  if (!token) return;
  await prisma.customerSession.updateMany({ where: { tokenHash: sha256(token), revokedAt: null }, data: { revokedAt: new Date() } });
}

export async function changePortalPassword(session: PortalSession, current: string, next: string) {
  const a = await prisma.customerAccount.findUniqueOrThrow({ where: { id: session.accountId } });
  if (!(await verify(a.passwordHash, current).catch(() => false))) throw Errors.validation('كلمة السر الحالية غير صحيحة.');
  const perr = portalPasswordError(next);
  if (perr) throw Errors.validation(perr);
  await prisma.$transaction([
    prisma.customerAccount.update({ where: { id: a.id }, data: { passwordHash: await hashPassword(next), passwordSetAt: new Date(), version: { increment: 1 } } }),
    prisma.customerSession.updateMany({ where: { accountId: a.id, revokedAt: null, NOT: { id: session.sessionId } }, data: { revokedAt: new Date() } }),
  ]);
}

/**
 * Everything the customer sees after logging in. Whitelisted fields only: no costs, profit,
 * supplier prices, internal notes, or anything about other customers.
 */
export async function portalOverview(session: PortalSession) {
  const c = await prisma.customer.findUniqueOrThrow({ where: { id: session.customerId }, select: { id: true, name: true, customerCode: true } });
  const orders = await prisma.order.findMany({
    where: { customerId: c.id, deletedAt: null },
    orderBy: { purchaseDate: 'desc' },
    select: {
      id: true, orderNo: true, vin: true, modelYear: true, modelText: true, makeId: true, trackingToken: true, trackingEnabled: true, trackingHidePrice: true, trackingHideBalance: true,
      dealCurrency: true, salePrice: true, wNet: true, customerFines: true, abPaid: true, acRemaining: true, currentLocationText: true,
      status: { select: { nameAr: true, category: true } }, container: { select: { eta: true, deletedAt: true } },
    },
  });
  const labels = new Map((await prisma.lookupItem.findMany({ where: { id: { in: orders.map((o) => o.makeId).filter((x): x is string => !!x) } }, select: { id: true, labelAr: true } })).map((l) => [l.id, l.labelAr]));
  const today = todayTripoli();
  const cars = orders.map((o) => {
    const priced = dec(o.salePrice).gt(0);
    const eta = o.container && !o.container.deletedAt ? fromDbDate(o.container.eta) : null;
    return {
      orderNo: o.orderNo, make: labels.get(o.makeId ?? '') ?? null, model: o.modelText, year: o.modelYear, vinLast6: o.vin.slice(-6),
      statusAr: o.status.nameAr, category: o.status.category, location: o.currentLocationText, eta, daysRemaining: daysUntilArrival(eta, today),
      trackingToken: o.trackingEnabled ? o.trackingToken : null,
      money: {
        currency: o.dealCurrency,
        total: o.trackingHidePrice || !priced ? null : dec(o.wNet).plus(o.customerFines).toFixed(2),
        paid: o.trackingHideBalance ? null : dec(o.abPaid).toFixed(2),
        remaining: o.trackingHideBalance || !priced ? null : dec(o.acRemaining).toFixed(2),
      },
    };
  });
  const totals = await customerTotals(c.id);
  const st = await buildCustomerStatement(c.id);
  return {
    customer: { name: c.name, code: c.customerCode },
    cars,
    totals: { cars: totals.cars, paidUsd: totals.paidUsd, remainingUsd: totals.remainingUsd, byCurrency: totals.byCurrency },
    lydPerUsd: await rateForDate(today),
    statement: { closing: st.closing, rows: st.rows.map((r) => ({ date: r.date, description: r.description, orderNo: r.orderNo, debit: r.debit, credit: r.credit, balance: r.balance, currency: r.currency, original: r.original })) },
  };
}
