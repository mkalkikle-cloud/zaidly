import { beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase } from '../helpers/db';
import { prisma } from '@/lib/db';
import { makeSuperAdmin } from '../helpers/actors';
import { dashboard, liveBalanceSheet } from '@/services/reports.service';
import { trialBalance } from '@/services/accounting/engine';

describe('base seed (clean start)', () => {
  beforeAll(freshDatabase);
  it('creates reference data only — no business data', async () => {
    expect(await prisma.account.count()).toBeGreaterThan(40);
    expect(await prisma.carStatus.count()).toBe(13);
    expect(await prisma.role.count()).toBe(6);
    expect(await prisma.cashAccount.count()).toBe(2);
    for (const n of [
      prisma.order.count(), prisma.customer.count(), prisma.container.count(), prisma.payment.count(),
      prisma.expense.count(), prisma.journalEntry.count(), prisma.user.count(), prisma.fine.count(),
    ]) expect(await n).toBe(0);
  });
  it('settings defaults: 6.5 / 20% / 3 days', async () => {
    const rate = await prisma.exchangeRate.findFirstOrThrow();
    expect(rate.rate.toString()).toBe('6.5');
    expect((await prisma.setting.findUniqueOrThrow({ where: { key: 'customs.rate' } })).value).toBe('0.20');
    expect((await prisma.setting.findUniqueOrThrow({ where: { key: 'auction.deadlineBusinessDays' } })).value).toBe(3);
  });
  it('audit log cannot be updated or deleted', async () => {
    await prisma.auditLog.create({ data: { action: 'TEST', module: 'TEST', descriptionAr: 'اختبار' } });
    await expect(prisma.auditLog.deleteMany({})).rejects.toThrow(/append-only/);
    await expect(prisma.auditLog.updateMany({ data: { action: 'X' } })).rejects.toThrow(/append-only/);
  });
  it('unbalanced journal entry is rejected by the database', async () => {
    const acc = await prisma.account.findFirstOrThrow({ where: { systemKey: 'BOX_USD' } });
    const acc2 = await prisma.account.findFirstOrThrow({ where: { systemKey: 'CAPITAL' } });
    const { newId } = await import('@/lib/ids');
    await expect(
      prisma.$transaction(async (tx) => {
        const id = newId();
        await tx.journalEntry.create({ data: { id, entryNo: 'JV-T-1', businessDate: new Date('2026-01-01'), sourceType: 'TEST', descriptionAr: 'x', kind: 'MANUAL' } });
        const base = { currency: 'USD' as const, exchangeRate: '6.5', amountLyd: '0', amountOriginal: '0' };
        await tx.journalLine.create({ data: { id: newId(), entryId: id, lineNo: 1, accountId: acc.id, debitUsd: '100', ...base } });
        await tx.journalLine.create({ data: { id: newId(), entryId: id, lineNo: 2, accountId: acc2.id, creditUsd: '99', ...base } });
      }),
    ).rejects.toThrow(/JOURNAL_UNBALANCED/);
  });
  it('clean start: every dashboard KPI and live balance figure is zero (§20.9)', async () => {
    const admin = await makeSuperAdmin();
    const d = await dashboard(admin, {});
    expect(d.kpis.carCount).toBe(0);
    for (const [k, v] of Object.entries(d.kpis)) {
      if (k === 'carCount') continue;
      expect(v, k).not.toBeNull();
      expect(Number((v as { usd: string }).usd), k).toBe(0);
      expect(Number((v as { lyd: string }).lyd), k).toBe(0);
    }
    expect(d.byStatus.every((s) => s.count === 0)).toBe(true);
    const live = await liveBalanceSheet(admin);
    expect(Number(live.totalAssets)).toBe(0);
    expect(Number(live.totalLiabilities)).toBe(0);
    expect(Number(live.profitYear)).toBe(0);
    const tb = await trialBalance(prisma);
    expect(tb.balanced).toBe(true);
    expect(Number(tb.totalDebit)).toBe(0);
  });
});
