import { beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase } from '../helpers/db';
import { makeUser } from '../helpers/actors';
import { prisma } from '@/lib/db';
import { balanceByKey, postEntry, reverseSource, syncSource, trialBalance, type PostingDoc } from '@/services/accounting/engine';
import type { Actor } from '@/services/actor';
import { dec } from '@/domain/money';

const usd = (debitKey: string, creditKey: string, amount: string, date = '2026-02-10'): PostingDoc => ({
  businessDate: date, descriptionAr: 'اختبار',
  lines: [
    { account: debitKey as never, debit: amount, currency: 'USD', amountOriginal: amount, rate: '6.5', cashAccountId: debitKey === 'BOX_USD' ? cash : null },
    { account: creditKey as never, credit: amount, currency: 'USD', amountOriginal: amount, rate: '6.5' },
  ],
});
let cash = '';
let admin: Actor;

describe('accounting engine', () => {
  beforeAll(async () => {
    await freshDatabase();
    admin = await makeUser('ADMIN');
    cash = (await prisma.cashAccount.findFirstOrThrow({ where: { currency: 'USD' } })).id;
  });

  it('posts a balanced entry with a gapless JV number', async () => {
    await prisma.$transaction((tx) => postEntry(tx, admin, 'TEST', 't1', usd('BOX_USD', 'CAPITAL', '1000.00')));
    const e = await prisma.journalEntry.findFirstOrThrow({ where: { sourceId: 't1' } });
    expect(e.entryNo).toBe('JV-2026-000001');
    expect((await balanceByKey(prisma, 'BOX_USD')).toFixed(2)).toBe('1000.00');
  });

  it('rejects an unbalanced entry (application level)', async () => {
    const bad: PostingDoc = { businessDate: '2026-02-10', descriptionAr: 'x', lines: [
      { account: 'BOX_USD', debit: '10', currency: 'USD', amountOriginal: '10', rate: '6.5', cashAccountId: cash },
      { account: 'CAPITAL', credit: '9.99', currency: 'USD', amountOriginal: '9.99', rate: '6.5' }] };
    await expect(prisma.$transaction((tx) => postEntry(tx, admin, 'TEST', 'bad', bad))).rejects.toThrow(/غير متوازن/);
  });

  it('requires sub-ledger dimensions', async () => {
    const d: PostingDoc = { businessDate: '2026-02-10', descriptionAr: 'x', lines: [
      { account: 'RECEIVABLE', debit: '10', currency: 'USD', amountOriginal: '10', rate: '6.5' },
      { account: 'SALES', credit: '10', currency: 'USD', amountOriginal: '10', rate: '6.5', orderId: 'x' }] };
    await expect(prisma.$transaction((tx) => postEntry(tx, admin, 'TEST', 'dim', d))).rejects.toThrow(/الحساب الفرعي/);
  });

  it('syncSource is idempotent and re-posts only on change (reverse + post)', async () => {
    await prisma.$transaction((tx) => syncSource(tx, admin, 'DOC', 'd1', [usd('BOX_USD', 'CAPITAL', '200.00')]));
    const r = await prisma.$transaction((tx) => syncSource(tx, admin, 'DOC', 'd1', [usd('BOX_USD', 'CAPITAL', '200.00')]));
    expect(r.changed).toBe(false);
    expect(await prisma.journalEntry.count({ where: { sourceId: 'd1' } })).toBe(1);
    await prisma.$transaction((tx) => syncSource(tx, admin, 'DOC', 'd1', [usd('BOX_USD', 'CAPITAL', '250.00')]));
    expect(await prisma.journalEntry.count({ where: { sourceId: 'd1' } })).toBe(3); // original + reversal + new
    expect(await prisma.journalEntry.count({ where: { sourceId: 'd1', isActive: true } })).toBe(1);
    expect((await balanceByKey(prisma, 'BOX_USD')).toFixed(2)).toBe('1250.00');
    await prisma.$transaction((tx) => syncSource(tx, admin, 'DOC', 'd1', []));
    expect((await balanceByKey(prisma, 'BOX_USD')).toFixed(2)).toBe('1000.00');
    expect((await trialBalance(prisma)).balanced).toBe(true);
  });

  it('reversal entries are dated on the original business date', async () => {
    await prisma.$transaction((tx) => syncSource(tx, admin, 'DOC', 'd2', [usd('BOX_USD', 'CAPITAL', '5.00', '2026-01-05')]));
    await prisma.$transaction((tx) => reverseSource(tx, admin, 'DOC', 'd2'));
    const rev = await prisma.journalEntry.findFirstOrThrow({ where: { sourceId: 'd2', kind: 'REVERSAL' } });
    expect(rev.businessDate.toISOString().slice(0, 10)).toBe('2026-01-05');
  });

  it('closed periods block posting and reversal', async () => {
    await prisma.$transaction((tx) => syncSource(tx, admin, 'DOC', 'd3', [usd('BOX_USD', 'CAPITAL', '7.00', '2026-03-03')]));
    await prisma.fiscalPeriod.create({ data: { id: crypto.randomUUID(), year: 2026, month: 3, status: 'CLOSED' } });
    await expect(prisma.$transaction((tx) => syncSource(tx, admin, 'DOC', 'd3', []))).rejects.toThrow(/مغلقة/);
    await expect(prisma.$transaction((tx) => postEntry(tx, admin, 'TEST', 'x', usd('BOX_USD', 'CAPITAL', '1.00', '2026-03-20')))).rejects.toThrow(/مغلقة/);
  });

  it('journal lines cannot be edited or deleted', async () => {
    await expect(prisma.journalLine.deleteMany({})).rejects.toThrow(/IMMUTABLE/);
    await expect(prisma.journalLine.updateMany({ data: { memo: 'x' } })).rejects.toThrow(/IMMUTABLE/);
  });

  it('trial balance balances', async () => {
    const tb = await trialBalance(prisma);
    expect(tb.balanced).toBe(true);
    expect(tb.totalDebit).toBe(tb.totalCredit);
  });
});

describe('date boundaries are time-zone safe', () => {
  it('entries dated on the "to" date are included regardless of the DB session time zone', async () => {
    await prisma.$executeRawUnsafe(`SET TIME ZONE 'America/Los_Angeles'`);
    const admin2 = await makeUser('ADMIN');
    const cash2 = (await prisma.cashAccount.findFirstOrThrow({ where: { currency: 'USD' } })).id;
    await prisma.$transaction((tx) => postEntry(tx, admin2, 'TEST', 'tz', { businessDate: '2026-02-20', descriptionAr: 'tz', lines: [
      { account: 'BOX_USD', debit: '3', currency: 'USD', amountOriginal: '3', rate: '6.5', cashAccountId: cash2 },
      { account: 'CAPITAL', credit: '3', currency: 'USD', amountOriginal: '3', rate: '6.5' }] }));
    const upTo = await trialBalance(prisma, { to: '2026-02-20' });
    const capital = upTo.rows.find((r) => r.code === '3101')!;
    const all = (await trialBalance(prisma, {})).rows.find((r) => r.code === '3101')!;
    expect(dec(all.balance).minus(dec(capital.balance)).abs().lt(1000)).toBe(true);
    const only = await trialBalance(prisma, { from: '2026-02-20', to: '2026-02-20' });
    expect(only.rows.find((r) => r.code === '3101')!.credit).toBe('3.00');
  });
});
