import type { Currency, EntryKind, Prisma } from '@prisma/client';
import { prisma, type Tx } from '@/lib/db';
import { newId } from '@/lib/ids';
import { AppError, Errors } from '@/lib/errors';
import { dec, round2, sum, type Dec } from '@/domain/money';
import { toDbDate, fromDbDate, yearOf, monthOf, type IsoDate } from '@/domain/dates';
import type { AccKey } from '@/domain/seed-data';
import { nextDocNo } from '../sequence.service';
import type { Actor } from '../actor';

export interface Dims {
  customerId?: string | null;
  supplierId?: string | null;
  orderId?: string | null;
  employeeId?: string | null;
  cashAccountId?: string | null;
  containerId?: string | null;
}

export interface PostingLine extends Dims {
  account: AccKey | { id: string };
  /** USD base amount; exactly one of debit/credit > 0 */
  debit?: Dec | string;
  credit?: Dec | string;
  currency: Currency;
  /** amount in the line's own currency (e.g. LYD cash) */
  amountOriginal: Dec | string;
  rate: Dec | string;
  amountLyd?: Dec | string;
  memo?: string | null;
}

export interface PostingDoc {
  businessDate: IsoDate;
  descriptionAr: string;
  kind?: EntryKind;
  lines: PostingLine[];
}

const accountCache = new Map<string, { id: string; isPostable: boolean; isActive: boolean; subledger: string; nameAr: string }>();

export async function accountId(db: Tx | typeof prisma, key: AccKey | { id: string }): Promise<string> {
  return (await accountInfo(db, key)).id;
}

async function accountInfo(db: Tx | typeof prisma, key: AccKey | { id: string }) {
  const ck = typeof key === 'string' ? `k:${key}` : `i:${key.id}`;
  const hit = accountCache.get(ck);
  if (hit) return hit;
  const a = typeof key === 'string' ? await db.account.findUnique({ where: { systemKey: key } }) : await db.account.findUnique({ where: { id: key.id } });
  if (!a) throw new AppError('ACCOUNT_MISSING', `الحساب المحاسبي غير موجود (${typeof key === 'string' ? key : key.id}).`, 500);
  const info = { id: a.id, isPostable: a.isPostable, isActive: a.isActive, subledger: a.subledger, nameAr: a.nameAr };
  if (typeof key === 'string') accountCache.set(ck, info); // system accounts never change identity
  return info;
}
export function clearAccountCache() {
  accountCache.clear();
}

// ─────────────── periods ───────────────

export async function isPeriodClosed(db: Tx | typeof prisma, date: IsoDate): Promise<boolean> {
  const p = await db.fiscalPeriod.findUnique({ where: { year_month: { year: yearOf(date), month: monthOf(date) } } });
  return p?.status === 'CLOSED';
}

export async function assertPeriodOpen(db: Tx | typeof prisma, date: IsoDate): Promise<void> {
  if (await isPeriodClosed(db, date)) throw Errors.periodClosed(`${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`);
}

// ─────────────── normalization ───────────────

interface NormLine {
  accountId: string;
  debitUsd: Dec;
  creditUsd: Dec;
  currency: Currency;
  amountOriginal: Dec;
  exchangeRate: Dec;
  amountLyd: Dec;
  dims: Required<Dims>;
  memo: string | null;
}

const SUBLEDGER_DIM: Record<string, keyof Dims> = { CUSTOMER: 'customerId', SUPPLIER: 'supplierId', ORDER: 'orderId', EMPLOYEE: 'employeeId', CASH_ACCOUNT: 'cashAccountId' };

async function normalize(db: Tx | typeof prisma, doc: PostingDoc): Promise<NormLine[]> {
  const out: NormLine[] = [];
  for (const l of doc.lines) {
    const d = round2(l.debit ?? 0);
    const c = round2(l.credit ?? 0);
    if (d.isNeg() || c.isNeg()) throw new AppError('NEGATIVE_LINE', 'قيمة سالبة في القيد.', 500);
    if (d.isZero() && c.isZero()) continue; // zero lines are dropped
    if (!d.isZero() && !c.isZero()) throw new AppError('BOTH_SIDES', 'سطر قيد مدين ودائن معاً.', 500);
    const info = await accountInfo(db, l.account);
    if (!info.isPostable || !info.isActive) throw new AppError('ACCOUNT_NOT_POSTABLE', `الحساب «${info.nameAr}» لا يقبل الترحيل.`, 422);
    const dimKey = SUBLEDGER_DIM[info.subledger];
    if (dimKey && !l[dimKey]) throw new AppError('DIM_REQUIRED', `الحساب «${info.nameAr}» يتطلب تحديد الحساب الفرعي.`, 500);
    const rate = dec(l.rate);
    const usd = d.isZero() ? c : d;
    const orig = round2(l.amountOriginal);
    out.push({
      accountId: info.id, debitUsd: d, creditUsd: c, currency: l.currency, amountOriginal: orig.abs(), exchangeRate: rate,
      amountLyd: l.amountLyd !== undefined ? round2(l.amountLyd).abs() : l.currency === 'LYD' ? orig.abs() : round2(usd.times(rate)),
      dims: { customerId: l.customerId ?? null, supplierId: l.supplierId ?? null, orderId: l.orderId ?? null, employeeId: l.employeeId ?? null, cashAccountId: l.cashAccountId ?? null, containerId: l.containerId ?? null },
      memo: l.memo ?? null,
    });
  }
  return out;
}

function assertBalanced(lines: NormLine[]) {
  const dr = sum(lines.map((l) => l.debitUsd));
  const cr = sum(lines.map((l) => l.creditUsd));
  if (!dr.eq(cr)) throw new AppError('UNBALANCED', `القيد غير متوازن (مدين ${dr.toFixed(2)} ≠ دائن ${cr.toFixed(2)}).`, 422);
  if (lines.length < 2) throw new AppError('UNBALANCED', 'القيد يجب أن يحتوي سطرين على الأقل.', 422);
}

function fingerprint(date: IsoDate, desc: string, lines: NormLine[]): string {
  const ls = lines
    .map((l) => [l.accountId, l.debitUsd.toFixed(2), l.creditUsd.toFixed(2), l.currency, l.amountOriginal.toFixed(2), l.exchangeRate.toFixed(6), l.amountLyd.toFixed(2),
      l.dims.customerId, l.dims.supplierId, l.dims.orderId, l.dims.employeeId, l.dims.cashAccountId, l.dims.containerId].join('|'))
    .sort();
  return `${date}#${desc}#${ls.join(';')}`;
}

// ─────────────── posting ───────────────

async function insertEntry(tx: Tx, actor: Actor | null, sourceType: string, sourceId: string | null, date: IsoDate, desc: string, kind: EntryKind, lines: NormLine[], reversesEntryId: string | null = null) {
  const id = newId();
  const entryNo = await nextDocNo(tx, 'JOURNAL', yearOf(date));
  await tx.journalEntry.create({
    data: { id, entryNo, businessDate: toDbDate(date), sourceType, sourceId, descriptionAr: desc, kind, isActive: kind !== 'REVERSAL', reversesEntryId, postedById: actor && actor.roleCode !== 'SYSTEM' ? actor.userId : null },
  });
  await tx.journalLine.createMany({
    data: lines.map((l, i) => ({
      id: newId(), entryId: id, lineNo: i + 1, accountId: l.accountId, debitUsd: l.debitUsd.toFixed(4), creditUsd: l.creditUsd.toFixed(4), currency: l.currency,
      amountOriginal: l.amountOriginal.toFixed(4), exchangeRate: l.exchangeRate.toFixed(6), amountLyd: l.amountLyd.toFixed(4), memo: l.memo, ...l.dims,
    })),
  });
  return id;
}

/** Post a standalone entry (manual journals, opening balances). */
export async function postEntry(tx: Tx, actor: Actor | null, sourceType: string, sourceId: string | null, doc: PostingDoc): Promise<string> {
  await assertPeriodOpen(tx, doc.businessDate);
  const lines = await normalize(tx, doc);
  assertBalanced(lines);
  return insertEntry(tx, actor, sourceType, sourceId, doc.businessDate, doc.descriptionAr, doc.kind ?? 'AUTO', lines);
}

/** Reverse every active entry of a source (dated on each original date, D-22). */
export async function reverseSource(tx: Tx, actor: Actor | null, sourceType: string, sourceId: string): Promise<number> {
  const active = await tx.journalEntry.findMany({ where: { sourceType, sourceId, isActive: true }, include: { lines: true } });
  for (const e of active) {
    const date = fromDbDate(e.businessDate)!;
    await assertPeriodOpen(tx, date);
    const lines: NormLine[] = e.lines.map((l) => ({
      accountId: l.accountId, debitUsd: dec(l.creditUsd), creditUsd: dec(l.debitUsd), currency: l.currency, amountOriginal: dec(l.amountOriginal),
      exchangeRate: dec(l.exchangeRate), amountLyd: dec(l.amountLyd),
      dims: { customerId: l.customerId, supplierId: l.supplierId, orderId: l.orderId, employeeId: l.employeeId, cashAccountId: l.cashAccountId, containerId: l.containerId },
      memo: l.memo,
    }));
    await tx.journalEntry.update({ where: { id: e.id }, data: { isActive: false } });
    await insertEntry(tx, actor, sourceType, sourceId, date, `عكس: ${e.descriptionAr}`, 'REVERSAL', lines, e.id);
  }
  return active.length;
}

/**
 * Make the ledger reflect the CURRENT state of a source document (projection).
 * If the desired entries equal the active ones → no-op. Otherwise reverse all active entries and post the desired ones.
 * Pass docs = [] to remove the source from the books (delete / waive / unlink).
 */
export async function syncSource(tx: Tx, actor: Actor | null, sourceType: string, sourceId: string, docs: PostingDoc[]): Promise<{ changed: boolean }> {
  const desired: Array<{ doc: PostingDoc; lines: NormLine[]; fp: string }> = [];
  for (const d of docs) {
    const lines = await normalize(tx, d);
    if (lines.length === 0) continue;
    assertBalanced(lines);
    desired.push({ doc: d, lines, fp: fingerprint(d.businessDate, d.descriptionAr, lines) });
  }
  const active = await tx.journalEntry.findMany({ where: { sourceType, sourceId, isActive: true }, include: { lines: true }, orderBy: { postedAt: 'asc' } });
  const activeFps = active.map((e) =>
    fingerprint(fromDbDate(e.businessDate)!, e.descriptionAr, e.lines.map((l) => ({
      accountId: l.accountId, debitUsd: dec(l.debitUsd), creditUsd: dec(l.creditUsd), currency: l.currency, amountOriginal: dec(l.amountOriginal), exchangeRate: dec(l.exchangeRate),
      amountLyd: dec(l.amountLyd), dims: { customerId: l.customerId, supplierId: l.supplierId, orderId: l.orderId, employeeId: l.employeeId, cashAccountId: l.cashAccountId, containerId: l.containerId }, memo: l.memo,
    }))),
  );
  if (activeFps.slice().sort().join('\n') === desired.map((d) => d.fp).sort().join('\n')) return { changed: false };
  await reverseSource(tx, actor, sourceType, sourceId);
  for (const d of desired) {
    await assertPeriodOpen(tx, d.doc.businessDate);
    await insertEntry(tx, actor, sourceType, sourceId, d.doc.businessDate, d.doc.descriptionAr, d.doc.kind ?? 'AUTO', d.lines);
  }
  return { changed: true };
}

// ─────────────── balances ───────────────

export interface BalanceFilter extends Dims {
  accountIds?: string[];
  from?: IsoDate;
  to?: IsoDate;
}

function lineWhere(f: BalanceFilter): Prisma.JournalLineWhereInput {
  return {
    ...(f.accountIds ? { accountId: { in: f.accountIds } } : {}),
    ...(f.customerId ? { customerId: f.customerId } : {}),
    ...(f.supplierId ? { supplierId: f.supplierId } : {}),
    ...(f.orderId ? { orderId: f.orderId } : {}),
    ...(f.employeeId ? { employeeId: f.employeeId } : {}),
    ...(f.cashAccountId ? { cashAccountId: f.cashAccountId } : {}),
    ...(f.containerId ? { containerId: f.containerId } : {}),
    ...(f.from || f.to ? { entry: { businessDate: { ...(f.from ? { gte: toDbDate(f.from) } : {}), ...(f.to ? { lte: toDbDate(f.to) } : {}) } } } : {}),
  };
}

/** Debit − credit in USD (all entries incl. reversal pairs, which net to zero). */
export async function balanceUsd(db: Tx | typeof prisma, f: BalanceFilter): Promise<Dec> {
  const r = await db.journalLine.aggregate({ where: lineWhere(f), _sum: { debitUsd: true, creditUsd: true } });
  return dec(r._sum.debitUsd).minus(dec(r._sum.creditUsd));
}

/** Native-currency balance of lines in a given currency (e.g. LYD cash). */
export async function balanceNative(db: Tx | typeof prisma, f: BalanceFilter, currency: Currency): Promise<{ native: Dec; usd: Dec }> {
  const lines = await db.journalLine.findMany({ where: { ...lineWhere(f), currency }, select: { debitUsd: true, creditUsd: true, amountOriginal: true } });
  let native = dec(0);
  let usd = dec(0);
  for (const l of lines) {
    const isDebit = dec(l.debitUsd).gt(0);
    native = isDebit ? native.plus(dec(l.amountOriginal)) : native.minus(dec(l.amountOriginal));
    usd = usd.plus(dec(l.debitUsd)).minus(dec(l.creditUsd));
  }
  return { native, usd };
}

export async function balanceByKey(db: Tx | typeof prisma, key: AccKey, dims: Dims = {}, to?: IsoDate): Promise<Dec> {
  return balanceUsd(db, { accountIds: [await accountId(db, key)], ...dims, to });
}

export interface TrialRow { accountId: string; code: string; nameAr: string; type: string; debit: string; credit: string; balance: string }

export async function trialBalance(db: Tx | typeof prisma, opts: { from?: IsoDate; to?: IsoDate } = {}): Promise<{ rows: TrialRow[]; totalDebit: string; totalCredit: string; balanced: boolean }> {
  const params: unknown[] = [];
  let cond = '';
  // dates are passed as ISO strings and cast to ::date (never as timestamps — session time zone must not shift the boundary)
  if (opts.from) { toDbDate(opts.from); params.push(opts.from); cond += ` AND e."businessDate" >= $${params.length}::date`; }
  if (opts.to) { toDbDate(opts.to); params.push(opts.to); cond += ` AND e."businessDate" <= $${params.length}::date`; }
  const rows = await db.$queryRawUnsafe<Array<{ accountId: string; code: string; nameAr: string; type: string; dr: string; cr: string }>>(
    `SELECT a.id AS "accountId", a.code, a."nameAr", a.type::text AS type, COALESCE(SUM(l."debitUsd"),0)::text AS dr, COALESCE(SUM(l."creditUsd"),0)::text AS cr
     FROM journal_lines l JOIN journal_entries e ON e.id = l."entryId" JOIN accounts a ON a.id = l."accountId"
     WHERE 1=1 ${cond} GROUP BY a.id, a.code, a."nameAr", a.type ORDER BY a.code`, ...params);
  let td = dec(0);
  let tc = dec(0);
  const out: TrialRow[] = [];
  for (const r of rows) {
    const bal = dec(r.dr).minus(dec(r.cr));
    if (dec(r.dr).isZero() && dec(r.cr).isZero()) continue;
    const debit = bal.gt(0) ? bal : dec(0);
    const credit = bal.lt(0) ? bal.neg() : dec(0);
    td = td.plus(debit);
    tc = tc.plus(credit);
    out.push({ accountId: r.accountId, code: r.code, nameAr: r.nameAr, type: r.type, debit: debit.toFixed(2), credit: credit.toFixed(2), balance: bal.toFixed(2) });
  }
  return { rows: out, totalDebit: td.toFixed(2), totalCredit: tc.toFixed(2), balanced: td.eq(tc) };
}

/** Accounts hierarchy (for COA screen). */
export async function chartOfAccounts() {
  return prisma.account.findMany({ orderBy: { code: 'asc' } });
}

export { round2, dec };
