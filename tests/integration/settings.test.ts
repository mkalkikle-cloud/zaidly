import { beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase } from '../helpers/db';
import { makeUser } from '../helpers/actors';
import { prisma } from '@/lib/db';
import { rateForDate, setRate, resolveRate, assertBusinessDate, updateSetting, upsertItem, upsertStatus } from '@/services/settings.service';
import { addDays, todayTripoli } from '@/domain/dates';

describe('settings', () => {
  beforeAll(freshDatabase);

  it('rate history: each date resolves to the rate effective then; adding a new rate changes nothing in the past', async () => {
    const admin = await makeUser('ADMIN');
    await setRate(admin, { effectiveDate: '2026-01-01', rate: '6.2' });
    await setRate(admin, { effectiveDate: '2026-06-01', rate: '6.8' });
    expect(await rateForDate('2026-03-15')).toBe('6.2');
    expect(await rateForDate('2026-06-01')).toBe('6.8');
    const before = await prisma.exchangeRate.findMany({ orderBy: { effectiveDate: 'asc' } });
    await setRate(admin, { effectiveDate: '2026-09-01', rate: '7.1' });
    const after = await prisma.exchangeRate.findMany({ where: { id: { in: before.map((b) => b.id) } }, orderBy: { effectiveDate: 'asc' } });
    expect(after.map((r) => r.rate.toString())).toEqual(before.map((r) => r.rate.toString()));
    expect(await rateForDate('2026-03-15')).toBe('6.2');
  });

  it('rate override needs rate.edit', async () => {
    const sales = await makeUser('SALES');
    const acc = await makeUser('ACCOUNTANT');
    await expect(resolveRate(sales, '2026-03-15', '9.9')).rejects.toThrow(/صلاحية/);
    expect(await resolveRate(sales, '2026-03-15', null)).toBe('6.2');
    expect(await resolveRate(acc, '2026-03-15', '6.25')).toBe('6.25');
  });

  it('business date window: normal users today only, admins any date', async () => {
    const sales = await makeUser('SALES');
    const admin = await makeUser('ADMIN');
    expect(() => assertBusinessDate(sales, todayTripoli())).not.toThrow();
    expect(() => assertBusinessDate(sales, addDays(todayTripoli(), -1))).toThrow(/خارج النطاق/);
    expect(() => assertBusinessDate(admin, '2020-01-01')).not.toThrow();
  });

  it('settings validation and permissions', async () => {
    const admin = await makeUser('ADMIN');
    const viewer = await makeUser('VIEWER');
    await expect(updateSetting(viewer, 'customs.rate', '0.25')).rejects.toThrow(/صلاحية/);
    await expect(updateSetting(admin, 'customs.rate', 'abc')).rejects.toThrow();
    await updateSetting(admin, 'customs.rate', '0.25');
    expect((await prisma.setting.findUniqueOrThrow({ where: { key: 'customs.rate' } })).value).toBe('0.25');
  });

  it('lists are editable; duplicates rejected; system statuses keep their category', async () => {
    const admin = await makeUser('ADMIN');
    const a = await upsertItem(admin, { listType: 'AUCTION', labelAr: 'Manheim' });
    await expect(upsertItem(admin, { listType: 'AUCTION', labelAr: 'Manheim' })).rejects.toThrow(/موجود/);
    expect(a.sortOrder).toBeGreaterThan(0);
    const st = await prisma.carStatus.findUniqueOrThrow({ where: { systemKey: 'DELIVERED' } });
    await expect(upsertStatus(admin, { id: st.id, nameAr: 'مسلّمة', category: 'READY', sortOrder: st.sortOrder })).rejects.toThrow(/تصنيف/);
    const renamed = await upsertStatus(admin, { id: st.id, nameAr: 'مسلّمة للعميل', category: 'DELIVERED', sortOrder: st.sortOrder });
    expect(renamed.nameAr).toBe('مسلّمة للعميل');
  });
});
