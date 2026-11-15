import { beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase } from '../helpers/db';
import { makeUser } from '../helpers/actors';
import { goldenOrder, makeContainer, lookup, vin } from '../helpers/fixtures';
import { prisma } from '@/lib/db';
import { balanceByKey, trialBalance } from '@/services/accounting/engine';
import { createOrder, getOrder, updateOrder, addCost, assignToContainer, revertCustomsToEstimate } from '@/services/orders.service';
import { updateContainer } from '@/services/containers.service';
import { setRate } from '@/services/settings.service';
import type { Actor } from '@/services/actor';
import { dec } from '@/domain/money';
import { orderSchema } from '@/lib/schemas/orders';

let admin: Actor;
async function invariant(orderId: string) {
  const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  const inv = await balanceByKey(prisma, 'INVENTORY', { orderId });
  const cogs = await balanceByKey(prisma, 'COGS', { orderId });
  expect(inv.plus(cogs).toFixed(2)).toBe(dec(o.vTotalCost).toFixed(2));
  expect((await trialBalance(prisma)).balanced).toBe(true);
}

describe('orders & containers — formulas and postings', () => {
  beforeAll(async () => {
    await freshDatabase();
    admin = await makeUser('ADMIN');
    await setRate(admin, { effectiveDate: '2026-01-01', rate: '6.5' });
  });

  it('golden car: N, P, Q, R, V, X, Y, AD + order number', async () => {
    const c = await makeContainer(admin, 'MSKU1234567', '1800');
    const o = await goldenOrder(admin, { containerId: c.id });
    expect(o.orderNo).toMatch(/^FC-\d{4}-0001$/);
    expect(o.nUsTotal.toFixed(2)).toBe('5600.00');
    expect(o.pOceanShare.toFixed(2)).toBe('1800.00');
    expect(o.qCif.toFixed(2)).toBe('7400.00');
    expect(o.rCustoms.toFixed(2)).toBe('1480.00');
    expect(o.vTotalCost.toFixed(2)).toBe('10230.00');
    expect(o.xProfitUsd!.toFixed(2)).toBe('1270.00');
    expect(o.yMargin!.times(100).toFixed(2)).toBe('11.04');
    expect(o.adAuctionDeadline.toISOString().slice(0, 10)).toBe('2026-10-20');
    await invariant(o.id);
    expect((await balanceByKey(prisma, 'ACCRUED_CUSTOMS', { orderId: o.id })).toFixed(2)).toBe('-1480.00');
  });

  it('VIN and lot uniqueness', async () => {
    const auction = await lookup('AUCTION', 'Copart');
    await expect(createOrder(admin, { purchaseDate: '2026-10-15', auctionId: auction.id, lotNo: '999', vin: '1HGCV1F30LA000000', modelYear: 2020, dealCurrency: 'USD' })).rejects.toThrow(/مسجل مسبقاً/);
    await expect(createOrder(admin, { purchaseDate: '2026-10-15', auctionId: auction.id, lotNo: '12345678', vin: vin(), modelYear: 2020, dealCurrency: 'USD' })).rejects.toThrow(/اللوت/);
    const iaa = await lookup('AUCTION', 'IAA');
    const ok = await createOrder(admin, { purchaseDate: '2026-10-15', auctionId: iaa.id, lotNo: '12345678', vin: vin(), modelYear: 2020, dealCurrency: 'USD' });
    expect(ok.order.lotNo).toBe('12345678');
  });

  it('adding/removing cars re-allocates the container exactly (remainder on last car)', async () => {
    const c = await makeContainer(admin, 'MSCU7654321', '1000');
    const auction = await lookup('AUCTION', 'Copart');
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const r = await createOrder(admin, { purchaseDate: '2026-11-02', auctionId: auction.id, lotNo: `L-${i}-${Date.now()}`, vin: vin(), modelYear: 2019, dealCurrency: 'USD', containerId: c.id, costs: { k: '1000' } });
      ids.push(r.order.id);
    }
    const shares = await prisma.order.findMany({ where: { id: { in: ids } }, orderBy: { orderNo: 'asc' } });
    expect(shares.map((s) => s.pOceanShare.toFixed(2))).toEqual(['333.33', '333.33', '333.34']);
    expect((await balanceByKey(prisma, 'UNALLOCATED_SHIPPING', { containerId: c.id })).toFixed(2)).toBe('0.00');
    await assignToContainer(admin, [ids[2]!], null);
    const after = await prisma.order.findMany({ where: { id: { in: ids } }, orderBy: { orderNo: 'asc' } });
    expect(after.map((s) => s.pOceanShare.toFixed(2))).toEqual(['500.00', '500.00', '0.00']);
    for (const id of ids) await invariant(id);
    // switch to BY_VALUE then MANUAL
    const cc = await prisma.container.findUniqueOrThrow({ where: { id: c.id } });
    await updateContainer(admin, c.id, { containerNo: cc.containerNo, shippingLineSupplierId: cc.shippingLineSupplierId, statusId: cc.statusId, totalShippingCost: '1000', currency: 'USD', allocationMethod: 'MANUAL', manualShares: { [ids[0]!]: '700', [ids[1]!]: '300' }, exchangeRate: '6.5', version: cc.version });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: ids[0]! } })).pOceanShare.toFixed(2)).toBe('700.00');
    const cc2 = await prisma.container.findUniqueOrThrow({ where: { id: c.id } });
    await expect(updateContainer(admin, c.id, { containerNo: cc2.containerNo, shippingLineSupplierId: cc2.shippingLineSupplierId, statusId: cc2.statusId, totalShippingCost: '1000', currency: 'USD', allocationMethod: 'MANUAL', manualShares: { [ids[0]!]: '700', [ids[1]!]: '200' }, exchangeRate: '6.5', version: cc2.version })).rejects.toThrow(/مجموع الحصص/);
    // adding a car to a MANUAL container reverts to EQUAL (D-16)
    await assignToContainer(admin, [ids[2]!], c.id);
    expect((await prisma.container.findUniqueOrThrow({ where: { id: c.id } })).allocationMethod).toBe('EQUAL');
  });

  it('customs actual replaces the estimate in cost and accounting', async () => {
    const o = (await prisma.order.findFirstOrThrow({ where: { lotNo: '12345678' }, orderBy: { createdAt: 'asc' } }));
    const agent = await prisma.supplier.create({ data: { id: crypto.randomUUID(), supplierType: 'CLEARANCE_AGENT', name: 'مخلص اختبار' } });
    await addCost(admin, o.id, { costType: 'CUSTOMS_ACTUAL', businessDate: '2026-12-15', amount: '9100', currency: 'LYD', exchangeRate: '7', settlement: 'PAYABLE', supplierId: agent.id, cashAccountId: null, description: null });
    const after = await prisma.order.findUniqueOrThrow({ where: { id: o.id } });
    expect(after.customsMode).toBe('ACTUAL');
    expect(after.rCustoms.toFixed(2)).toBe('1300.00');
    expect(after.vTotalCost.toFixed(2)).toBe('10050.00');
    expect((await balanceByKey(prisma, 'ACCRUED_CUSTOMS', { orderId: o.id })).toFixed(2)).toBe('0.00');
    await invariant(o.id);
    await expect(revertCustomsToEstimate(admin, o.id, 'x')).rejects.toThrow(/احذف/);
  });

  it('customs rate snapshot is frozen per car', async () => {
    const auction = await lookup('AUCTION', 'Copart');
    const r = await createOrder(admin, { purchaseDate: '2026-11-03', auctionId: auction.id, lotNo: `S-${Date.now()}`, vin: vin(), modelYear: 2021, dealCurrency: 'USD', costs: { k: '1000' } });
    expect(r.order.customsRateSnapshot!.toString()).toBe('0.2');
    await prisma.setting.update({ where: { key: 'customs.rate' }, data: { value: '0.30' } });
    const o = await prisma.order.findUniqueOrThrow({ where: { id: r.order.id } });
    await updateOrder(admin, o.id, { purchaseDate: '2026-11-03', auctionId: auction.id, lotNo: o.lotNo, vin: o.vin, modelYear: 2021, dealCurrency: 'USD', salePrice: '0', version: o.version });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: o.id } })).rCustoms.toFixed(2)).toBe('200.00');
    await prisma.setting.update({ where: { key: 'customs.rate' }, data: { value: '0.20' } });
  });

  it('sales role never receives cost or profit fields from the server', async () => {
    const sales = await makeUser('SALES');
    const o = await prisma.order.findFirstOrThrow({ where: { lotNo: '12345678' } });
    const d = await getOrder(sales, o.id);
    expect(d.vTotalCost).toBeNull();
    expect(d.kBid).toBeNull();
    expect(d.xProfitUsd).toBeNull();
    expect(d.costEntries).toBeNull();
    expect(d.salePrice).not.toBeNull();
    await expect(addCost(sales, o.id, { costType: 'REPAIR', businessDate: '2026-11-13', amount: '1', currency: 'USD', exchangeRate: null, settlement: 'PAYABLE', supplierId: null, cashAccountId: null, description: null })).rejects.toThrow(/صلاحية/);
  });

  it('optimistic locking: second editor gets a conflict', async () => {
    const o = await prisma.order.findFirstOrThrow({ where: { lotNo: '12345678' } });
    const base = { purchaseDate: '2026-10-15', auctionId: o.auctionId, lotNo: o.lotNo, vin: o.vin, modelYear: 2020, dealCurrency: 'USD' as const, salePrice: '11500', containerId: o.containerId, version: o.version };
    await updateOrder(admin, o.id, { ...base, yardLocation: 'A' });
    await expect(updateOrder(admin, o.id, { ...base, yardLocation: 'B' })).rejects.toThrow(/مستخدم آخر/);
  });
  it('blank optional cost boxes in the order form mean "not entered" (not a validation error)', () => {
    const r = orderSchema.safeParse({ purchaseDate: '2026-10-15', auctionId: '01900000-0000-7000-8000-000000000000', lotNo: '1', vin: 'JHMCV1F30LA700001', modelYear: 2020, dealCurrency: 'USD', salePrice: '', costs: { k: '4200', l: '', m: '', s: '', t: '', u: '' } });
    expect(r.success, JSON.stringify(r.error?.issues)).toBe(true);
    expect(r.data?.costs).toMatchObject({ k: '4200' });
    expect(r.data?.costs?.s).toBeUndefined();
    expect(orderSchema.safeParse({ purchaseDate: '2026-10-15', auctionId: '01900000-0000-7000-8000-000000000000', lotNo: '1', vin: 'x', modelYear: 2020, dealCurrency: 'USD', costs: { k: '12.345' } }).success).toBe(false);
  });

  it('a role without price visibility can edit a priced car; the price and currency are kept', async () => {
    const o = await goldenOrder(admin, { lot: '55500011', vin: vin() });
    const logistics = await makeUser('LOGISTICS');
    const fresh = await prisma.order.findUniqueOrThrow({ where: { id: o.id } });
    // what the edit form sends for this role: no salePrice; currency default from the redacted view
    await updateOrder(logistics, o.id, { purchaseDate: '2026-10-15', auctionId: fresh.auctionId, lotNo: fresh.lotNo, vin: fresh.vin, modelYear: 2020, dealCurrency: 'LYD', containerId: fresh.containerId, yardLocation: 'Savannah GA', version: fresh.version });
    const after = await prisma.order.findUniqueOrThrow({ where: { id: o.id } });
    expect(after.yardLocation).toBe('Savannah GA');
    expect(after.salePrice.toFixed(2)).toBe('11500.00');
    expect(after.dealCurrency).toBe('USD');
    await invariant(o.id);
  });
});
