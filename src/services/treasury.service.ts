import type { Currency } from '@prisma/client';
import { prisma, type Tx } from '@/lib/db';
import { newId } from '@/lib/ids';
import { AppError, Errors } from '@/lib/errors';
import { audit } from './audit.service';
import { requirePermission, requireAdmin, type Actor } from './actor';
import { accountId, balanceNative, syncSource, type PostingLine } from './accounting/engine';
import { dec, round2, type Dec } from '@/domain/money';
import { fromDbDate, toDbDate, type IsoDate } from '@/domain/dates';
import { assertBusinessDate } from './settings.service';

export async function listCashAccounts(includeInactive = false) {
  const accs = await prisma.cashAccount.findMany({ where: { deletedAt: null, ...(includeInactive ? {} : { isActive: true }) }, orderBy: [{ kind: 'asc' }, { currency: 'asc' }, { nameAr: 'asc' }] });
  return Promise.all(accs.map(async (a) => {
    const b = await balanceNative(prisma, { cashAccountId: a.id, accountIds: [a.glAccountId] }, a.currency);
    return { ...a, balanceNative: b.native.toFixed(2), balanceUsd: b.usd.toFixed(2) };
  }));
}

export async function getCashAccount(db: Tx | typeof prisma, id: string) {
  const a = await db.cashAccount.findUnique({ where: { id } });
  if (!a || a.deletedAt) throw Errors.notFound('الخزينة / الحساب المصرفي');
  if (!a.isActive) throw Errors.validation(`«${a.nameAr}» موقوفة.`);
  return a;
}

/** Line for money leaving/entering a cash account. For LYD accounts leaving, USD = average carrying cost. */
export async function cashLine(db: Tx, cashAccountId: string, side: 'debit' | 'credit', amount: Dec | string, opts: { rate: Dec | string; usd?: Dec | string; asOf: IsoDate; excludeSource?: { type: string; id: string }; memo?: string }): Promise<PostingLine> {
  const acc = await db.cashAccount.findUniqueOrThrow({ where: { id: cashAccountId } });
  const amt = round2(amount);
  let usd = opts.usd !== undefined ? round2(opts.usd) : acc.currency === 'USD' ? amt : round2(amt.div(dec(opts.rate)));
  if (side === 'credit' && acc.currency === 'LYD' && opts.usd === undefined) {
    usd = await carryingUsd(db, acc.id, acc.glAccountId, amt, opts.asOf, opts.excludeSource) ?? usd;
  }
  return {
    account: { id: acc.glAccountId }, [side]: usd, currency: acc.currency, amountOriginal: amt, rate: opts.rate, cashAccountId: acc.id,
    amountLyd: acc.currency === 'LYD' ? amt : round2(usd.times(dec(opts.rate))), memo: opts.memo,
  } as PostingLine;
}

/** USD carrying value of `lyd` taken out of a LYD account at its average cost as of a date (null when balance ≤ 0). */
export async function carryingUsd(db: Tx, cashAccountId: string, glAccountId: string, lyd: Dec, asOf: IsoDate, exclude?: { type: string; id: string }): Promise<Dec | null> {
  const rows = await db.journalLine.findMany({
    where: { cashAccountId, accountId: glAccountId, entry: { businessDate: { lte: toDbDate(asOf) }, ...(exclude ? { NOT: { sourceType: exclude.type, sourceId: exclude.id } } : {}) } },
    select: { debitUsd: true, creditUsd: true, amountOriginal: true },
  });
  let n = dec(0);
  let u = dec(0);
  for (const r of rows) {
    const deb = dec(r.debitUsd).gt(0);
    n = deb ? n.plus(dec(r.amountOriginal)) : n.minus(dec(r.amountOriginal));
    u = u.plus(dec(r.debitUsd)).minus(dec(r.creditUsd));
  }
  if (n.lte(0) || u.lte(0)) return null;
  return round2(u.times(lyd).div(n));
}

export async function createCashAccount(actor: Actor, input: { kind: 'BOX' | 'BANK'; nameAr: string; currency: Currency; bankName?: string | null; iban?: string | null }) {
  requireAdmin(actor);
  const parentKey = input.kind === 'BOX' ? 'CASH_GROUP' : 'BANK_GROUP';
  return prisma.$transaction(async (tx) => {
    const parent = await tx.account.findUniqueOrThrow({ where: { systemKey: parentKey } });
    if (await tx.cashAccount.findUnique({ where: { nameAr: input.nameAr.trim() } })) throw Errors.validation('الاسم مستخدم لخزينة أخرى.');
    const siblings = await tx.account.findMany({ where: { parentId: parent.id }, select: { code: true } });
    const next = siblings.reduce((m, s) => Math.max(m, Number(s.code.slice(parent.code.length)) || 0), 0) + 1;
    const gl = await tx.account.create({
      data: { id: newId(), code: `${parent.code}${String(next).padStart(2, '0')}`, nameAr: input.nameAr.trim(), type: 'ASSET', parentId: parent.id, subledger: 'CASH_ACCOUNT', currency: input.currency, isSystem: true },
    });
    const ca = await tx.cashAccount.create({ data: { id: newId(), kind: input.kind, nameAr: input.nameAr.trim(), currency: input.currency, glAccountId: gl.id, bankName: input.bankName ?? null, iban: input.iban ?? null, createdById: actor.userId } });
    await audit(tx, actor, { action: 'CREATE', module: 'TREASURY', entityType: 'CashAccount', entityId: ca.id, descriptionAr: `إنشاء ${input.kind === 'BOX' ? 'خزينة' : 'حساب مصرفي'} «${ca.nameAr}» (${input.currency})`, after: ca });
    return ca;
  });
}

export async function setCashAccountActive(actor: Actor, id: string, active: boolean) {
  requireAdmin(actor);
  const a = await prisma.cashAccount.findUniqueOrThrow({ where: { id } });
  if (!active) {
    const b = await balanceNative(prisma, { cashAccountId: id, accountIds: [a.glAccountId] }, a.currency);
    if (!b.native.isZero()) throw Errors.validation('لا يمكن إيقاف خزينة رصيدها ليس صفراً.');
  }
  await prisma.$transaction(async (tx) => {
    await tx.cashAccount.update({ where: { id }, data: { isActive: active, version: { increment: 1 } } });
    await audit(tx, actor, { action: 'UPDATE', module: 'TREASURY', entityType: 'CashAccount', entityId: id, descriptionAr: `${active ? 'تفعيل' : 'إيقاف'} «${a.nameAr}»` });
  });
}

// ─────────────── transfers & exchange ───────────────

export interface TransferInput {
  fromCashAccountId: string;
  toCashAccountId: string;
  businessDate: IsoDate;
  fromAmount: string;
  toAmount?: string;
  feeAmount?: string;
  notes?: string | null;
}

/** Build the ledger projection of a transfer (P-19 / P-20). */
export async function transferDocs(tx: Tx, t: { id: string; fromCashAccountId: string; toCashAccountId: string; businessDate: Date; fromAmount: unknown; toAmount: unknown; exchangeRate: unknown; feeAmount: unknown; kind: string; deletedAt: Date | null }) {
  if (t.deletedAt) return [];
  const date = fromDbDate(t.businessDate)!;
  const from = await tx.cashAccount.findUniqueOrThrow({ where: { id: t.fromCashAccountId } });
  const to = await tx.cashAccount.findUniqueOrThrow({ where: { id: t.toCashAccountId } });
  const rate = dec(t.exchangeRate as string);
  const fromAmt = dec(t.fromAmount as string);
  const toAmt = dec(t.toAmount as string);
  const fee = dec(t.feeAmount as string);
  const ex = { type: 'CASH_TRANSFER', id: t.id };
  const lines: PostingLine[] = [];
  const credit = await cashLine(tx, from.id, 'credit', fromAmt.plus(fee), { rate, asOf: date, excludeSource: ex });
  const creditUsd = dec(credit.credit as Dec);
  const feeUsd = fee.isZero() ? dec(0) : round2(creditUsd.times(fee).div(fromAmt.plus(fee)));
  const transferredUsd = creditUsd.minus(feeUsd);
  lines.push(credit);
  if (!fee.isZero()) lines.push({ account: 'BANK_FEES', debit: feeUsd, currency: from.currency, amountOriginal: fee, rate });
  // value received: USD side is exact; LYD received from USD is valued at the USD given (no FX)
  const receivedUsd = to.currency === 'USD' ? toAmt : transferredUsd;
  lines.push(await cashLine(tx, to.id, 'debit', toAmt, { rate, usd: receivedUsd, asOf: date }));
  const diff = receivedUsd.minus(transferredUsd);
  if (diff.gt(0)) lines.push({ account: 'FX_GAIN', credit: diff, currency: 'USD', amountOriginal: diff, rate, memo: 'ربح فرق عملة' });
  if (diff.lt(0)) lines.push({ account: 'FX_LOSS', debit: diff.neg(), currency: 'USD', amountOriginal: diff.neg(), rate, memo: 'خسارة فرق عملة' });
  const desc = t.kind === 'EXCHANGE' ? `صرف عملة: ${fromAmt.toFixed(2)} ${from.currency} من «${from.nameAr}» إلى ${toAmt.toFixed(2)} ${to.currency} في «${to.nameAr}»` : `تحويل ${fromAmt.toFixed(2)} ${from.currency} من «${from.nameAr}» إلى «${to.nameAr}»`;
  return [{ businessDate: date, descriptionAr: desc, lines }];
}

function validateTransfer(from: { currency: Currency; id: string }, to: { currency: Currency; id: string }, input: TransferInput) {
  if (from.id === to.id) throw Errors.validation('اختر خزينتين مختلفتين.');
  const fromAmt = dec(input.fromAmount);
  if (fromAmt.lte(0)) throw Errors.validation('المبلغ يجب أن يكون أكبر من صفر.');
  const toAmt = from.currency === to.currency ? fromAmt : dec(input.toAmount ?? 0);
  if (toAmt.lte(0)) throw Errors.validation('أدخل المبلغ المستلم بالعملة الأخرى.');
  const rate = from.currency === to.currency ? null : from.currency === 'USD' ? toAmt.div(fromAmt) : fromAmt.div(toAmt);
  return { fromAmt, toAmt, rate };
}

export async function saveTransfer(actor: Actor, input: TransferInput & { id?: string; version?: number }) {
  requirePermission(actor, 'TREASURY', input.id ? 'edit' : 'create');
  assertBusinessDate(actor, input.businessDate);
  return prisma.$transaction(async (tx) => {
    const from = await getCashAccount(tx, input.fromCashAccountId);
    const to = await getCashAccount(tx, input.toCashAccountId);
    const v = validateTransfer(from, to, input);
    const { rateForDate } = await import('./settings.service');
    const rate = v.rate ? v.rate.toDecimalPlaces(6) : dec(await rateForDate(input.businessDate, tx));
    const fee = dec(input.feeAmount || 0);
    const bal = await balanceNative(tx, { cashAccountId: from.id, accountIds: [from.glAccountId], to: input.businessDate }, from.currency);
    const prevOut = input.id ? await tx.cashTransfer.findUnique({ where: { id: input.id } }) : null;
    const available = bal.native.plus(prevOut && prevOut.fromCashAccountId === from.id && !prevOut.deletedAt ? dec(prevOut.fromAmount).plus(dec(prevOut.feeAmount)) : 0);
    if (available.lt(v.fromAmt.plus(fee))) throw new AppError('INSUFFICIENT', `الرصيد غير كافٍ في «${from.nameAr}» (المتاح ${available.toFixed(2)} ${from.currency}).`, 422);
    const data = {
      kind: from.currency === to.currency ? 'TRANSFER' as const : 'EXCHANGE' as const, fromCashAccountId: from.id, toCashAccountId: to.id, businessDate: toDbDate(input.businessDate),
      fromAmount: v.fromAmt.toFixed(4), toAmount: v.toAmt.toFixed(4), exchangeRate: rate.toFixed(6), feeAmount: fee.toFixed(4), notes: input.notes ?? null,
    };
    let t;
    if (input.id) {
      const before = await tx.cashTransfer.findUniqueOrThrow({ where: { id: input.id } });
      const r = await tx.cashTransfer.updateMany({ where: { id: input.id, version: input.version ?? -1, deletedAt: null }, data: { ...data, version: { increment: 1 }, updatedById: actor.userId } });
      if (!r.count) throw Errors.conflict();
      t = await tx.cashTransfer.findUniqueOrThrow({ where: { id: input.id } });
      await audit(tx, actor, { action: 'UPDATE', module: 'TREASURY', entityType: 'CashTransfer', entityId: t.id, descriptionAr: 'تعديل تحويل بين الخزائن', before, after: t });
    } else {
      t = await tx.cashTransfer.create({ data: { id: newId(), ...data, createdById: actor.userId } });
      await audit(tx, actor, { action: 'CREATE', module: 'TREASURY', entityType: 'CashTransfer', entityId: t.id, descriptionAr: data.kind === 'EXCHANGE' ? 'صرف عملة بين الخزائن' : 'تحويل بين الخزائن', after: t });
    }
    await syncSource(tx, actor, 'CASH_TRANSFER', t.id, await transferDocs(tx, t));
    return t;
  });
}

export async function listTransfers(limit = 200) {
  return prisma.cashTransfer.findMany({ where: { deletedAt: null }, orderBy: [{ businessDate: 'desc' }, { createdAt: 'desc' }], take: limit });
}

/** Cash/bank book: chronological lines with running native and USD balances. */
export async function cashBook(actor: Actor, cashAccountId: string, from?: IsoDate, to?: IsoDate) {
  requirePermission(actor, 'TREASURY', 'view');
  const acc = await prisma.cashAccount.findUniqueOrThrow({ where: { id: cashAccountId } });
  const opening = from ? await balanceNative(prisma, { cashAccountId, accountIds: [acc.glAccountId], to: addDaysIso(from, -1) }, acc.currency) : { native: dec(0), usd: dec(0) };
  const lines = await prisma.journalLine.findMany({
    where: { cashAccountId, accountId: acc.glAccountId, entry: { businessDate: { ...(from ? { gte: toDbDate(from) } : {}), ...(to ? { lte: toDbDate(to) } : {}) } } },
    include: { entry: { select: { businessDate: true, descriptionAr: true, entryNo: true, sourceType: true, sourceId: true, kind: true } } },
    orderBy: [{ entry: { businessDate: 'asc' } }, { entry: { postedAt: 'asc' } }, { lineNo: 'asc' }],
  });
  let n = opening.native;
  let u = opening.usd;
  const rows = lines.map((l) => {
    const isIn = dec(l.debitUsd).gt(0);
    const amt = dec(l.amountOriginal);
    n = isIn ? n.plus(amt) : n.minus(amt);
    u = u.plus(dec(l.debitUsd)).minus(dec(l.creditUsd));
    return { id: l.id, date: fromDbDate(l.entry.businessDate), entryNo: l.entry.entryNo, description: l.entry.descriptionAr, kind: l.entry.kind, in: isIn ? amt.toFixed(2) : null, out: isIn ? null : amt.toFixed(2), balance: n.toFixed(2), balanceUsd: u.toFixed(2) };
  });
  return { account: acc, opening: opening.native.toFixed(2), closing: n.toFixed(2), rows };
}

function addDaysIso(d: IsoDate, n: number): IsoDate {
  const x = toDbDate(d);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}

export { accountId };
