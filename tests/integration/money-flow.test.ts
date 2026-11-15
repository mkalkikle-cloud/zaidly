import { todayTripoli } from '@/domain/dates';
import { beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase } from '../helpers/db';
import { makeUser } from '../helpers/actors';
import { goldenOrder, makeContainer, lookup, vin } from '../helpers/fixtures';
import { prisma } from '@/lib/db';
import { balanceByKey, trialBalance } from '@/services/accounting/engine';
import { createCustomer, customerStatement, customerLedgerBalance, createAdjustment, mergeCustomers } from '@/services/customers.service';
import { createPayment, allocatePayment } from '@/services/payments.service';
import { confirmSale, createOrder } from '@/services/orders.service';
import { requestDiscount, decideDiscount } from '@/services/discounts.service';
import { createFine, waiveFine } from '@/services/fines.service';
import { softDelete, restore, purge, changeBusinessDate } from '@/services/recycle-bin.service';
import { saveSupplierPayment, supplierBalance } from '@/services/suppliers.service';
import { createExpense } from '@/services/expenses.service';
import { incomeStatement, balanceSheet, dashboard, liveBalanceSheet } from '@/services/reports.service';
import { setRate } from '@/services/settings.service';
import type { Actor } from '@/services/actor';
import { dec } from '@/domain/money';

let admin: Actor;
let usdBox = '';
let lydBox = '';

async function books(orderId?: string) {
  const tb = await trialBalance(prisma);
  expect(tb.balanced).toBe(true);
  if (orderId) {
    const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    const inv = await balanceByKey(prisma, 'INVENTORY', { orderId });
    const cogs = await balanceByKey(prisma, 'COGS', { orderId });
    expect(inv.plus(cogs).toFixed(2)).toBe(dec(o.vTotalCost).toFixed(2));
  }
}

describe('end-to-end money flow (golden car, LYD+USD, discounts, fines, delete/restore)', () => {
  beforeAll(async () => {
    await freshDatabase();
    admin = await makeUser('ADMIN');
    await setRate(admin, { effectiveDate: '2026-01-01', rate: '6.5' });
    usdBox = (await prisma.cashAccount.findFirstOrThrow({ where: { currency: 'USD' } })).id;
    lydBox = (await prisma.cashAccount.findFirstOrThrow({ where: { currency: 'LYD' } })).id;
  });

  let orderId = '';
  let customerId = '';

  it('golden: payment 5000 USD → AB 5000, AC 6500 (before sale = deposit)', async () => {
    const { customer } = await createCustomer(admin, { name: 'أحمد محمد', phone1: '0912345678' });
    customerId = customer.id;
    expect(customer.phone1).toBe('218912345678');
    const c = await makeContainer(admin, 'MSKU1234567', '1800');
    const o = await goldenOrder(admin, { containerId: c.id, customerId });
    orderId = o.id;
    await createPayment(admin, { customerId, orderId, businessDate: '2026-11-02', amount: '5000', currency: 'USD', cashAccountId: usdBox, exchangeRate: '6.5' });
    const after = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(after.abPaid.toFixed(2)).toBe('5000.00');
    expect(after.acRemaining.toFixed(2)).toBe('6500.00');
    expect((await balanceByKey(prisma, 'CUSTOMER_DEPOSITS', { orderId })).toFixed(2)).toBe('-5000.00');
    await books(orderId);
  });

  it('sale confirmation: revenue, COGS = V, deposits applied to receivable', async () => {
    const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    await confirmSale(admin, orderId, { businessDate: '2026-11-10', version: o.version });
    expect((await balanceByKey(prisma, 'SALES', { orderId })).toFixed(2)).toBe('-11500.00');
    expect((await balanceByKey(prisma, 'COGS', { orderId })).toFixed(2)).toBe('10230.00');
    expect((await balanceByKey(prisma, 'INVENTORY', { orderId })).toFixed(2)).toBe('0.00');
    expect((await balanceByKey(prisma, 'CUSTOMER_DEPOSITS', { orderId })).toFixed(2)).toBe('0.00');
    expect((await balanceByKey(prisma, 'RECEIVABLE', { orderId })).toFixed(2)).toBe('6500.00');
    await books(orderId);
  });

  it('LYD payment on a USD deal: converted at the payment rate, exact remaining', async () => {
    await createPayment(admin, { customerId, orderId, businessDate: '2026-11-12', amount: '13000', currency: 'LYD', cashAccountId: lydBox, exchangeRate: '6.5' });
    const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(o.abPaid.toFixed(2)).toBe('7000.00');
    expect(o.acRemaining.toFixed(2)).toBe('4500.00');
    await books(orderId);
  });

  it('discount above the sales limit stays pending (no effect) until approved', async () => {
    const sales = await makeUser('SALES');
    const d = await requestDiscount(sales, { orderId, kind: 'FIXED', value: '500', reason: 'عميل دائم', businessDate: todayTripoli() });
    expect(d.status).toBe('PENDING');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).acRemaining.toFixed(2)).toBe('4500.00');
    expect(await prisma.notification.count({ where: { type: 'DISCOUNT_PENDING' } })).toBeGreaterThan(0);
    await decideDiscount(admin, d.id, true, null);
    const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(o.wNet.toFixed(2)).toBe('11000.00');
    expect(o.xProfitUsd!.toFixed(2)).toBe('770.00');
    expect(o.acRemaining.toFixed(2)).toBe('4000.00');
    expect((await balanceByKey(prisma, 'SALES_DISCOUNTS', { orderId })).toFixed(2)).toBe('500.00');
    await books(orderId);
  });

  it('fines: customer fine raises AC; company fine raises V and COGS', async () => {
    const t = await lookup('FINE_TYPE', 'أرضيات / تخزين الميناء');
    const other = await prisma.supplier.findFirstOrThrow({ where: { supplierType: 'OTHER' } });
    await createFine(admin, { orderId, fineTypeId: t.id, businessDate: '2026-11-13', amount: '100', currency: 'USD', chargedTo: 'CUSTOMER', settlement: 'PAYABLE' });
    const cf = await createFine(admin, { orderId, fineTypeId: t.id, businessDate: '2026-11-13', amount: '650', currency: 'LYD', exchangeRate: '6.5', chargedTo: 'COMPANY', settlement: 'PAYABLE', supplierId: other.id });
    let o = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(o.acRemaining.toFixed(2)).toBe('4100.00');
    expect(o.vTotalCost.toFixed(2)).toBe('10330.00');
    expect(o.xProfitUsd!.toFixed(2)).toBe('670.00');
    await books(orderId);
    await waiveFine(admin, cf.id, 'تفاوض مع الميناء');
    o = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(o.vTotalCost.toFixed(2)).toBe('10230.00');
    await books(orderId);
  });

  it('delete a wrong payment → reversed; restore → re-posted; trial balance always balanced', async () => {
    const p = await createPayment(admin, { customerId, orderId, businessDate: '2026-11-13', amount: '999', currency: 'USD', cashAccountId: usdBox, exchangeRate: '6.5' });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).acRemaining.toFixed(2)).toBe('3101.00');
    const bin = await softDelete(admin, 'Payment', p.id, 'دفعة مكررة بالخطأ');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).acRemaining.toFixed(2)).toBe('4100.00');
    await books(orderId);
    await restore(admin, bin.id);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).acRemaining.toFixed(2)).toBe('3101.00');
    await books(orderId);
    const bin2 = await softDelete(admin, 'Payment', p.id, 'نهائياً');
    await expect(purge(admin, bin2.id, 'خطأ')).rejects.toThrow(/حذف نهائي/);
    await purge(admin, bin2.id, 'حذف نهائي');
    expect(await prisma.payment.count({ where: { id: p.id } })).toBe(0);
    await books(orderId);
    expect(await prisma.auditLog.count({ where: { entityId: p.id, action: { in: ['DELETE', 'RESTORE', 'PURGE'] } } })).toBe(4);
  });

  it('admin date change re-dates accounting entries', async () => {
    const pay = await prisma.payment.findFirstOrThrow({ where: { orderId, currency: 'LYD' } });
    await changeBusinessDate(admin, 'Payment', pay.id, '2026-11-11', 'تصحيح تاريخ الإيصال');
    const e = await prisma.journalEntry.findFirstOrThrow({ where: { sourceType: 'PAYMENT', sourceId: pay.id, isActive: true } });
    expect(e.businessDate.toISOString().slice(0, 10)).toBe('2026-11-11');
    await books(orderId);
    const sales = await makeUser('SALES');
    await expect(changeBusinessDate(sales, 'Payment', pay.id, '2026-11-01', 'x x x')).rejects.toThrow(/صلاحية/);
  });

  it('customer statement equals the ledger balance', async () => {
    const st = await customerStatement(admin, customerId);
    expect(st.closing).toBe(st.ledgerBalance);
    expect(st.closing).toBe((await customerLedgerBalance(prisma, customerId)).toFixed(2));
    const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(st.closing).toBe(o.acRemaining.toFixed(2)); // USD deal: ledger (USD) = AC
  });

  it('LYD deal: payments in LYD settle exactly; realized FX on full settlement', async () => {
    const { customer } = await createCustomer(admin, { name: 'عميل دينار', phone1: '0921111111' });
    const auction = await lookup('AUCTION', 'Copart');
    const r = await createOrder(admin, { purchaseDate: '2026-11-01', auctionId: auction.id, lotNo: `LYD-${Date.now()}`, vin: vin(), modelYear: 2021, dealCurrency: 'LYD', salePrice: '65000', customerId: customer.id, costs: { k: '5000' } });
    await setRate(admin, { effectiveDate: '2026-11-05', rate: '6.5' });
    const o = await prisma.order.findUniqueOrThrow({ where: { id: r.order.id } });
    await confirmSale(admin, o.id, { businessDate: '2026-11-05', version: o.version });
    await createPayment(admin, { customerId: customer.id, orderId: o.id, businessDate: '2026-11-06', amount: '30000', currency: 'LYD', cashAccountId: lydBox, exchangeRate: '7' });
    await createPayment(admin, { customerId: customer.id, orderId: o.id, businessDate: '2026-11-07', amount: '35000', currency: 'LYD', cashAccountId: lydBox, exchangeRate: '7' });
    const after = await prisma.order.findUniqueOrThrow({ where: { id: o.id } });
    expect(after.acRemaining.toFixed(2)).toBe('0.00');
    // receivable $10000 at 6.5, collected 65000/7 = $9285.72 → FX loss 714.28 realized, receivable closed
    expect((await balanceByKey(prisma, 'RECEIVABLE', { orderId: o.id })).toFixed(2)).toBe('0.00');
    expect((await balanceByKey(prisma, 'FX_LOSS')).gt(700)).toBe(true);
    await books(o.id);
  });

  it('unallocated customer credit can be allocated later', async () => {
    const { customer } = await createCustomer(admin, { name: 'عربون مسبق' });
    const p = await createPayment(admin, { customerId: customer.id, businessDate: '2026-11-03', amount: '2000', currency: 'USD', cashAccountId: usdBox, exchangeRate: '6.5' });
    expect((await customerLedgerBalance(prisma, customer.id)).toFixed(2)).toBe('-2000.00');
    const auction = await lookup('AUCTION', 'IAA');
    const r = await createOrder(admin, { purchaseDate: '2026-11-04', auctionId: auction.id, lotNo: `U-${Date.now()}`, vin: vin(), modelYear: 2018, dealCurrency: 'USD', salePrice: '8000', customerId: customer.id });
    await allocatePayment(admin, { paymentId: p.id, orderId: r.order.id, amount: '1500', businessDate: '2026-11-05' });
    const o = await prisma.order.findUniqueOrThrow({ where: { id: r.order.id } });
    expect(o.abPaid.toFixed(2)).toBe('1500.00');
    expect((await customerLedgerBalance(prisma, customer.id)).toFixed(2)).toBe('-2000.00');
    await books(o.id);
  });

  it('supplier payment, expense, manual adjustment, merge keep the books balanced', async () => {
    await createPayment(admin, { customerId, businessDate: '2026-11-13', amount: '50000', currency: 'USD', cashAccountId: usdBox, exchangeRate: '6.5' });
    const copart = await prisma.supplier.findFirstOrThrow({ where: { name: 'Copart' } });
    const owed = await supplierBalance(prisma, copart.id);
    expect(owed.toFixed(2)).toBe('10250.00'); // golden K+L 5250 + LYD-deal car K 5000
    await saveSupplierPayment(admin, { supplierId: copart.id, businessDate: '2026-11-13', amount: '5250', currency: 'USD', cashAccountId: usdBox, exchangeRate: '6.5' });
    expect((await supplierBalance(prisma, copart.id)).toFixed(2)).toBe('5000.00');
    const cat = await lookup('EXPENSE_CATEGORY', 'إيجار');
    await createExpense(admin, { businessDate: '2026-11-13', categoryId: cat.id, description: 'إيجار المكتب', amount: '2600', currency: 'LYD', exchangeRate: '6.5', cashAccountId: lydBox });
    await createAdjustment(admin, { customerId, kind: 'DEBIT', businessDate: '2026-11-13', amount: '10', currency: 'USD', reason: 'رسوم تحويل' });
    const { customer: dup } = await createCustomer(admin, { name: 'أحمد محمد (مكرر)', phone1: '0912345678' });
    await createPayment(admin, { customerId: dup.id, businessDate: '2026-11-13', amount: '100', currency: 'USD', cashAccountId: usdBox, exchangeRate: '6.5' });
    const before = (await customerLedgerBalance(prisma, customerId)).plus(await customerLedgerBalance(prisma, dup.id));
    await mergeCustomers(admin, dup.id, customerId);
    expect((await customerLedgerBalance(prisma, customerId)).toFixed(2)).toBe(before.toFixed(2));
    await books(orderId);
  });

  it('reports reconcile: P&L net = balance-sheet current profit; assets = liabilities + equity', async () => {
    const pl = await incomeStatement(admin, {});
    const bs = await balanceSheet(admin);
    expect(bs.balanced).toBe(true);
    expect(pl.netProfit.usd).toBe(bs.currentProfit);
    expect(pl.totalExpenses.usd).toBe('1114.29'); // rent 2600 LYD @6.5 = 400 + realized FX loss 714.29
    const live = await liveBalanceSheet(admin);
    expect(dec(live.totalAssets).minus(dec(live.totalLiabilities)).toFixed(2)).toBe(live.netPosition);
    const d = await dashboard(admin, {});
    expect(d.kpis.carCount).toBeGreaterThan(0);
    const sales = await makeUser('SALES');
    await expect(liveBalanceSheet(sales)).rejects.toThrow(/صلاحية/);
    const sd = await dashboard(sales, {});
    expect(sd.kpis.totalCost).toBeNull();
    expect(sd.kpis.profitSold).toBeNull();
    expect(sd.kpis.netProfit).toBeNull();
  });
});
