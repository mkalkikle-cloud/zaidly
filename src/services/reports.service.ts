import type { StatusCategory } from '@prisma/client';
import { prisma } from '@/lib/db';
import { requireField, requirePermission, requireCapability, type Actor } from './actor';
import { accountId, balanceNative, trialBalance } from './accounting/engine';
import { dec, round2, sum, type Dec } from '@/domain/money';
import { diffDays, fromDbDate, toDbDate, todayTripoli, type IsoDate } from '@/domain/dates';
import { rateForDate } from './settings.service';
import type { AccKey } from '@/domain/seed-data';

async function sumByKeys(keys: AccKey[], f: { from?: IsoDate; to?: IsoDate }) {
  const ids = await Promise.all(keys.map((k) => accountId(prisma, k)));
  const where = { accountId: { in: ids }, ...(f.from || f.to ? { entry: { businessDate: { ...(f.from ? { gte: toDbDate(f.from) } : {}), ...(f.to ? { lte: toDbDate(f.to) } : {}) } } } : {}) };
  const lines = await prisma.journalLine.groupBy({ by: ['accountId'], where, _sum: { debitUsd: true, creditUsd: true } });
  // frozen LYD (signed like USD)
  const lyd = await prisma.journalLine.findMany({ where, select: { accountId: true, debitUsd: true, amountLyd: true } });
  const out: Record<string, { usd: Dec; lyd: Dec }> = {};
  for (const k of keys) out[k] = { usd: dec(0), lyd: dec(0) };
  for (const [i, k] of keys.entries()) {
    const g = lines.find((l) => l.accountId === ids[i]);
    out[k]!.usd = dec(g?._sum.debitUsd).minus(dec(g?._sum.creditUsd));
    out[k]!.lyd = sum(lyd.filter((l) => l.accountId === ids[i]).map((l) => (dec(l.debitUsd).gt(0) ? dec(l.amountLyd) : dec(l.amountLyd).neg())));
  }
  return out;
}

/** Income statement (P&L). Revenue shown positive; LYD = Σ frozen LYD of each transaction (D-03). */
export async function incomeStatement(actor: Actor, f: { from?: IsoDate; to?: IsoDate }) {
  requirePermission(actor, 'REPORTS', 'view');
  requireField(actor, 'profit.view');
  const revenueKeys: AccKey[] = ['SALES', 'SALES_DISCOUNTS', 'FINE_INCOME', 'FX_GAIN', 'OTHER_INCOME'];
  const cogsKeys: AccKey[] = ['COGS'];
  const expenseAccounts = await prisma.account.findMany({ where: { type: 'EXPENSE', isPostable: true }, orderBy: { code: 'asc' } });
  const rev = await sumByKeys(revenueKeys, f);
  const cogs = await sumByKeys(cogsKeys, f);
  const expWhere = { accountId: { in: expenseAccounts.map((a) => a.id) }, ...(f.from || f.to ? { entry: { businessDate: { ...(f.from ? { gte: toDbDate(f.from) } : {}), ...(f.to ? { lte: toDbDate(f.to) } : {}) } } } : {}) };
  const expLines = await prisma.journalLine.findMany({ where: expWhere, select: { accountId: true, debitUsd: true, creditUsd: true, amountLyd: true } });
  const expenses = expenseAccounts.map((a) => {
    const ls = expLines.filter((l) => l.accountId === a.id);
    return { code: a.code, nameAr: a.nameAr, usd: sum(ls.map((l) => dec(l.debitUsd).minus(dec(l.creditUsd)))), lyd: sum(ls.map((l) => (dec(l.debitUsd).gt(0) ? dec(l.amountLyd) : dec(l.amountLyd).neg()))) };
  }).filter((e) => !e.usd.isZero());
  const r = (k: AccKey) => ({ usd: rev[k]!.usd.neg(), lyd: rev[k]!.lyd.neg() });
  const netSales = { usd: r('SALES').usd.plus(r('SALES_DISCOUNTS').usd), lyd: r('SALES').lyd.plus(r('SALES_DISCOUNTS').lyd) };
  const grossProfit = { usd: netSales.usd.minus(cogs.COGS!.usd), lyd: netSales.lyd.minus(cogs.COGS!.lyd) };
  const otherIncome = { usd: r('FINE_INCOME').usd.plus(r('FX_GAIN').usd).plus(r('OTHER_INCOME').usd), lyd: r('FINE_INCOME').lyd.plus(r('FX_GAIN').lyd).plus(r('OTHER_INCOME').lyd) };
  const totalExp = { usd: sum(expenses.map((e) => e.usd)), lyd: sum(expenses.map((e) => e.lyd)) };
  const net = { usd: grossProfit.usd.plus(otherIncome.usd).minus(totalExp.usd), lyd: grossProfit.lyd.plus(otherIncome.lyd).minus(totalExp.lyd) };
  const fmt = (x: { usd: Dec; lyd: Dec }) => ({ usd: x.usd.toFixed(2), lyd: x.lyd.toFixed(2) });
  return {
    sales: fmt(r('SALES')), discounts: fmt(r('SALES_DISCOUNTS')), netSales: fmt(netSales), cogs: fmt(cogs.COGS!), grossProfit: fmt(grossProfit),
    fineIncome: fmt(r('FINE_INCOME')), fxGain: fmt(r('FX_GAIN')), otherIncome: fmt(r('OTHER_INCOME')), totalOtherIncome: fmt(otherIncome),
    expenses: expenses.map((e) => ({ code: e.code, nameAr: e.nameAr, ...fmt(e) })), totalExpenses: fmt(totalExp), netProfit: fmt(net),
  };
}

export interface BsLine { code: string; nameAr: string; usd: string }

/** Balance sheet as of a date (USD base; LYD column = USD × rate of the date, labelled). */
export async function balanceSheet(actor: Actor, asOf: IsoDate = todayTripoli()) {
  requirePermission(actor, 'REPORTS', 'view');
  requireField(actor, 'profit.view');
  const tb = await trialBalance(prisma, { to: asOf });
  const group = (type: string, sign: 1 | -1): BsLine[] => tb.rows.filter((r) => r.type === type).map((r) => ({ code: r.code, nameAr: r.nameAr, usd: dec(r.balance).times(sign).toFixed(2) })).filter((r) => !dec(r.usd).isZero());
  const assets = group('ASSET', 1);
  const liabilities = group('LIABILITY', -1);
  const equity = group('EQUITY', -1);
  const pl = tb.rows.filter((r) => ['REVENUE', 'COGS', 'EXPENSE'].includes(r.type));
  const currentProfit = sum(pl.map((r) => dec(r.balance))).neg();
  const totA = sum(assets.map((a) => a.usd));
  const totL = sum(liabilities.map((a) => a.usd));
  const totE = sum(equity.map((a) => a.usd)).plus(currentProfit);
  const rate = await rateForDate(asOf);
  return {
    asOf, rate, assets, liabilities, equity, currentProfit: currentProfit.toFixed(2),
    totalAssets: totA.toFixed(2), totalLiabilities: totL.toFixed(2), totalEquity: totE.toFixed(2), balanced: round2(totA).eq(round2(totL.plus(totE))), trialBalanced: tb.balanced,
  };
}

/** Direct-method cash flow summary: every movement in cash/bank accounts grouped by what caused it. */
export async function cashFlow(actor: Actor, f: { from?: IsoDate; to?: IsoDate }) {
  requirePermission(actor, 'REPORTS', 'view');
  requireField(actor, 'profit.view');
  const cashAccs = await prisma.cashAccount.findMany();
  const lines = await prisma.journalLine.findMany({
    where: { accountId: { in: cashAccs.map((c) => c.glAccountId) }, entry: { businessDate: { ...(f.from ? { gte: toDbDate(f.from) } : {}), ...(f.to ? { lte: toDbDate(f.to) } : {}) } } },
    select: { debitUsd: true, creditUsd: true, entry: { select: { sourceType: true } } },
  });
  const LABEL: Record<string, string> = {
    PAYMENT: 'تحصيلات من العملاء (صافي الردود)', SUPPLIER_PAYMENT: 'مدفوعات للموردين والمزادات', ORDER_COST: 'تكاليف سيارات مدفوعة نقداً', FINE: 'غرامات مدفوعة نقداً',
    EXPENSE: 'مصاريف عامة', EMPLOYEE_TX: 'رواتب وسلف الموظفين', CASH_TRANSFER: 'تحويلات وصرف عملة (صافي)', OPENING: 'أرصدة افتتاحية', MANUAL: 'قيود يدوية (رأس مال/مسحوبات/أخرى)',
  };
  const map = new Map<string, { inflow: Dec; outflow: Dec }>();
  for (const l of lines) {
    const k = LABEL[l.entry.sourceType] ? l.entry.sourceType : 'MANUAL';
    const cur = map.get(k) ?? { inflow: dec(0), outflow: dec(0) };
    cur.inflow = cur.inflow.plus(dec(l.debitUsd));
    cur.outflow = cur.outflow.plus(dec(l.creditUsd));
    map.set(k, cur);
  }
  const rows = [...map.entries()].map(([k, v]) => ({ key: k, labelAr: LABEL[k]!, inflow: v.inflow.toFixed(2), outflow: v.outflow.toFixed(2), net: v.inflow.minus(v.outflow).toFixed(2) }));
  const byAccount = await Promise.all(cashAccs.map(async (c) => {
    const b = await balanceNative(prisma, { cashAccountId: c.id, accountIds: [c.glAccountId], to: f.to }, c.currency);
    return { nameAr: c.nameAr, currency: c.currency, native: b.native.toFixed(2), usd: b.usd.toFixed(2) };
  }));
  return { rows, net: sum(rows.map((r) => r.net)).toFixed(2), byAccount };
}

/** Receivables aging (0–30, 31–60, 61–90, 90+ days since sale recognition) per customer. */
export async function receivablesAging(actor: Actor, asOf: IsoDate = todayTripoli()) {
  requirePermission(actor, 'REPORTS', 'view');
  requireField(actor, 'balance.view');
  const orders = await prisma.order.findMany({ where: { deletedAt: null, saleStatus: 'CONFIRMED', acRemaining: { gt: 0 } }, include: { customer: { select: { id: true, name: true, phone1: true } } } });
  const rate = dec(await rateForDate(asOf));
  const byCustomer = new Map<string, { customer: { id: string; name: string; phone1: string | null }; b0: Dec; b31: Dec; b61: Dec; b91: Dec; total: Dec; orders: Array<{ orderNo: string; days: number; remaining: string; currency: string }> }>();
  for (const o of orders) {
    const days = diffDays(fromDbDate(o.saleBusinessDate)!, asOf);
    const usd = o.dealCurrency === 'USD' ? dec(o.acRemaining) : round2(dec(o.acRemaining).div(rate));
    const c = byCustomer.get(o.customerId!) ?? { customer: o.customer!, b0: dec(0), b31: dec(0), b61: dec(0), b91: dec(0), total: dec(0), orders: [] };
    if (days <= 30) c.b0 = c.b0.plus(usd); else if (days <= 60) c.b31 = c.b31.plus(usd); else if (days <= 90) c.b61 = c.b61.plus(usd); else c.b91 = c.b91.plus(usd);
    c.total = c.total.plus(usd);
    c.orders.push({ orderNo: o.orderNo, days, remaining: dec(o.acRemaining).toFixed(2), currency: o.dealCurrency });
    byCustomer.set(o.customerId!, c);
  }
  const rows = [...byCustomer.values()].sort((a, b) => b.total.comparedTo(a.total)).map((c) => ({ ...c, b0: c.b0.toFixed(2), b31: c.b31.toFixed(2), b61: c.b61.toFixed(2), b91: c.b91.toFixed(2), total: c.total.toFixed(2) }));
  const tot = (k: 'b0' | 'b31' | 'b61' | 'b91' | 'total') => sum(rows.map((r) => r[k])).toFixed(2);
  return { asOf, rate: rate.toString(), rows, totals: { b0: tot('b0'), b31: tot('b31'), b61: tot('b61'), b91: tot('b91'), total: tot('total') } };
}

/** Profit per car / container / make / month (based on cached formulas; sold = sale price > 0, like Excel X). */
export async function profitReport(actor: Actor, by: 'car' | 'container' | 'make' | 'month', f: { from?: IsoDate; to?: IsoDate }) {
  requirePermission(actor, 'REPORTS', 'view');
  requireField(actor, 'profit.view');
  const orders = await prisma.order.findMany({
    where: { deletedAt: null, salePrice: { gt: 0 }, ...(f.from || f.to ? { purchaseDate: { ...(f.from ? { gte: toDbDate(f.from) } : {}), ...(f.to ? { lte: toDbDate(f.to) } : {}) } } : {}) },
    include: { container: { select: { containerNo: true } }, customer: { select: { name: true } } },
    orderBy: { orderNo: 'asc' },
  });
  const makes = new Map((await prisma.lookupItem.findMany({ where: { listType: 'MAKE' } })).map((m) => [m.id, m.labelAr]));
  if (by === 'car') {
    return orders.map((o) => ({ key: o.orderNo, label: `${makes.get(o.makeId ?? '') ?? ''} ${o.modelText ?? ''} ${o.modelYear}`, customer: o.customer?.name ?? null, salesUsd: dec(o.wNetUsd).toFixed(2), costUsd: dec(o.vTotalCost).toFixed(2), profitUsd: dec(o.xProfitUsd).toFixed(2), margin: o.yMargin ? dec(o.yMargin).toFixed(6) : null, sold: o.saleStatus === 'CONFIRMED', count: 1 }));
  }
  const keyOf = (o: (typeof orders)[number]) => by === 'container' ? o.container?.containerNo ?? 'بدون حاوية' : by === 'make' ? makes.get(o.makeId ?? '') ?? 'غير محدد' : (o.saleBusinessDate ? fromDbDate(o.saleBusinessDate)! : fromDbDate(o.purchaseDate)!).slice(0, 7);
  const g = new Map<string, { sales: Dec; cost: Dec; profit: Dec; count: number }>();
  for (const o of orders) {
    const k = keyOf(o);
    const cur = g.get(k) ?? { sales: dec(0), cost: dec(0), profit: dec(0), count: 0 };
    cur.sales = cur.sales.plus(dec(o.wNetUsd));
    cur.cost = cur.cost.plus(dec(o.vTotalCost));
    cur.profit = cur.profit.plus(dec(o.xProfitUsd));
    cur.count++;
    g.set(k, cur);
  }
  return [...g.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => ({ key: k, label: k, customer: null, salesUsd: v.sales.toFixed(2), costUsd: v.cost.toFixed(2), profitUsd: v.profit.toFixed(2), margin: v.sales.gt(0) ? v.profit.div(v.sales).toFixed(6) : null, sold: true, count: v.count }));
}

// ─────────────── dashboard (Excel «لوحة التحكم» + additions) ───────────────

export async function dashboard(actor: Actor, f: { from?: IsoDate; to?: IsoDate }) {
  const where = { deletedAt: null, ...(f.from || f.to ? { purchaseDate: { ...(f.from ? { gte: toDbDate(f.from) } : {}), ...(f.to ? { lte: toDbDate(f.to) } : {}) } } : {}) };
  const agg = await prisma.order.aggregate({ where, _count: { _all: true }, _sum: { nUsTotal: true, pOceanShare: true, rCustoms: true, sPort: true, tLocal: true, uRepair: true, vTotalCost: true, abPaid: true } });
  const priced = await prisma.order.aggregate({ where: { ...where, salePrice: { gt: 0 } }, _sum: { wNetUsd: true, xProfitUsd: true } });
  // AB / AC in USD equivalent: USD deals as-is, LYD deals converted at each order's sale rate
  const pricedOrders = await prisma.order.findMany({ where: { ...where, salePrice: { gt: 0 } }, select: { dealCurrency: true, acRemaining: true, abPaid: true, saleRateSnapshot: true } });
  const toUsd = (o: { dealCurrency: string; saleRateSnapshot: unknown }, v: unknown) => (o.dealCurrency === 'USD' ? dec(v as string) : round2(dec(v as string).div(dec(o.saleRateSnapshot as string ?? '1'))));
  const remainingUsd = sum(pricedOrders.map((o) => toUsd(o, o.acRemaining)));
  const allOrders = await prisma.order.findMany({ where, select: { dealCurrency: true, abPaid: true, saleRateSnapshot: true } });
  const paidUsd = sum(allOrders.map((o) => toUsd(o, o.abPaid)));
  const expAgg = await prisma.expense.aggregate({ where: { deletedAt: null, ...(f.from || f.to ? { businessDate: { ...(f.from ? { gte: toDbDate(f.from) } : {}), ...(f.to ? { lte: toDbDate(f.to) } : {}) } } : {}) }, _sum: { amountUsd: true, amountLyd: true } });
  const statusCounts = await prisma.order.groupBy({ by: ['statusId'], where, _count: { _all: true } });
  const statuses = await prisma.carStatus.findMany({ orderBy: { sortOrder: 'asc' } });
  const auctions = await prisma.lookupItem.findMany({ where: { listType: 'AUCTION', deletedAt: null }, orderBy: { sortOrder: 'asc' } });
  const byAuction = await prisma.order.groupBy({ by: ['auctionId'], where, _count: { _all: true }, _sum: { nUsTotal: true } });
  const rate = dec(await rateForDate(todayTripoli()));
  // LYD side of every KPI: frozen LYD of the underlying transactions where they exist, else × today's rate (labelled)
  const n = (x: unknown) => dec(x as string | null);
  const canCost = actor.fields.has('cost.view');
  const canProfit = actor.fields.has('profit.view');
  const canBal = actor.fields.has('balance.view');
  const k = (usd: Dec, show: boolean) => (show ? { usd: usd.toFixed(2), lyd: round2(usd.times(rate)).toFixed(2) } : null);
  const profitSold = n(priced._sum.xProfitUsd);
  const expensesUsd = n(expAgg._sum.amountUsd);
  const today = todayTripoli();
  const etaDays = 14;
  const [overdueAuction, arriving, pendingDiscounts, pendingFines] = await Promise.all([
    prisma.order.findMany({ where: { deletedAt: null, status: { systemKey: 'AWAITING_AUCTION_PAYMENT' }, adAuctionDeadline: { lt: toDbDate(today) } }, select: { id: true, orderNo: true, vin: true, adAuctionDeadline: true }, orderBy: { adAuctionDeadline: 'asc' }, take: 50 }),
    prisma.container.findMany({ where: { deletedAt: null, eta: { gte: toDbDate(today), lte: toDbDate(new Date(Date.parse(today) + etaDays * 86400000).toISOString().slice(0, 10)) }, NOT: { statusId: { in: (await prisma.lookupItem.findMany({ where: { listType: 'CONTAINER_STATUS', code: { in: ['ARRIVED', 'UNLOADED'] } } })).map((s) => s.id) } } }, select: { id: true, containerNo: true, eta: true, carCount: true }, orderBy: { eta: 'asc' } }),
    canBal ? prisma.discount.count({ where: { deletedAt: null, status: 'PENDING' } }) : 0,
    prisma.fine.findMany({ where: { deletedAt: null, status: 'PENDING', ...(canCost ? {} : { chargedTo: 'CUSTOMER' }) }, select: { id: true, amount: true, currency: true, chargedTo: true, order: { select: { id: true, orderNo: true } }, container: { select: { containerNo: true } } }, take: 50, orderBy: { businessDate: 'asc' } }),
  ]);
  const overdueDays = Number((await prisma.setting.findUnique({ where: { key: 'alerts.overdueBalanceDays' } }))?.value ?? 30);
  const overdueBalances = canBal ? await prisma.order.findMany({ where: { deletedAt: null, saleStatus: 'CONFIRMED', acRemaining: { gt: 0 }, saleBusinessDate: { lt: toDbDate(new Date(Date.parse(today) - overdueDays * 86400000).toISOString().slice(0, 10)) } }, select: { id: true, orderNo: true, acRemaining: true, dealCurrency: true, saleBusinessDate: true, customer: { select: { id: true, name: true } } }, orderBy: { saleBusinessDate: 'asc' }, take: 50 }) : [];
  return {
    rate: rate.toString(),
    kpis: {
      carCount: agg._count._all,
      auctionPurchase: k(n(agg._sum.nUsTotal), canCost), oceanShipping: k(n(agg._sum.pOceanShare), canCost), customs: k(n(agg._sum.rCustoms), canCost),
      portTransportRepair: k(n(agg._sum.sPort).plus(n(agg._sum.tLocal)).plus(n(agg._sum.uRepair)), canCost), totalCost: k(n(agg._sum.vTotalCost), canCost),
      totalSales: k(n(priced._sum.wNetUsd), canBal), profitSold: k(profitSold, canProfit),
      generalExpenses: canProfit ? { usd: expensesUsd.toFixed(2), lyd: n(expAgg._sum.amountLyd).toFixed(2) } : null,
      netProfit: k(profitSold.minus(expensesUsd), canProfit), paidByCustomers: k(paidUsd, canBal), remainingOnCustomers: k(remainingUsd, canBal),
    },
    byStatus: statuses.map((s) => ({ id: s.id, nameAr: s.nameAr, category: s.category as StatusCategory, count: statusCounts.find((c) => c.statusId === s.id)?._count._all ?? 0 })),
    byAuction: auctions.map((a) => { const g = byAuction.find((b) => b.auctionId === a.id); return { nameAr: a.labelAr, count: g?._count._all ?? 0, purchaseUsd: canCost ? n(g?._sum.nUsTotal).toFixed(2) : null }; }),
    alerts: { overdueAuction, arriving, pendingDiscounts, pendingFines, overdueBalances },
  };
}

/** Monthly chart series (sale-month): sales, profit; plus cash position. */
export async function dashboardCharts(actor: Actor, months = 12) {
  const since = new Date();
  since.setUTCMonth(since.getUTCMonth() - (months - 1), 1);
  const sold = await prisma.order.findMany({ where: { deletedAt: null, saleStatus: 'CONFIRMED', saleBusinessDate: { gte: since } }, select: { saleBusinessDate: true, wNetUsd: true, xProfitUsd: true } });
  const series: Array<{ month: string; sales: number; profit: number; cars: number }> = [];
  for (let i = 0; i < months; i++) {
    const d = new Date(since);
    d.setUTCMonth(since.getUTCMonth() + i);
    const key = d.toISOString().slice(0, 7);
    const rows = sold.filter((o) => fromDbDate(o.saleBusinessDate)!.startsWith(key));
    series.push({ month: key, sales: Number(sum(rows.map((r) => r.wNetUsd)).toFixed(2)), profit: actor.fields.has('profit.view') ? Number(sum(rows.map((r) => r.xProfitUsd ?? 0)).toFixed(2)) : 0, cars: rows.length });
  }
  return { series };
}

/** Admin-only live balance sheet / financial position (prompt §10.4). */
export async function liveBalanceSheet(actor: Actor) {
  requireCapability(actor, 'balance_sheet.view');
  const today = todayTripoli();
  const cashAccs = await prisma.cashAccount.findMany({ where: { deletedAt: null }, orderBy: { nameAr: 'asc' } });
  const cash = await Promise.all(cashAccs.map(async (c) => {
    const b = await balanceNative(prisma, { cashAccountId: c.id, accountIds: [c.glAccountId] }, c.currency);
    return { id: c.id, nameAr: c.nameAr, kind: c.kind, currency: c.currency, native: b.native.toFixed(2), usd: b.usd.toFixed(2) };
  }));
  const bal = async (k: AccKey) => {
    const r = await prisma.journalLine.aggregate({ where: { accountId: await accountId(prisma, k) }, _sum: { debitUsd: true, creditUsd: true } });
    return dec(r._sum.debitUsd).minus(dec(r._sum.creditUsd));
  };
  // inventory by stage: per-order inventory balance grouped by the car's current status category
  const invId = await accountId(prisma, 'INVENTORY');
  const perOrder = await prisma.journalLine.groupBy({ by: ['orderId'], where: { accountId: invId }, _sum: { debitUsd: true, creditUsd: true } });
  const orderCats = await prisma.order.findMany({ where: { id: { in: perOrder.map((p) => p.orderId!).filter(Boolean) } }, select: { id: true, status: { select: { category: true } } } });
  const catOf = new Map(orderCats.map((o) => [o.id, o.status.category]));
  const STAGE: Record<string, string> = { PRE_SHIPPING: 'قبل الشحن', LOADED: 'في الطريق', IN_TRANSIT: 'في الطريق', ARRIVED: 'وصلت', DOMESTIC: 'وصلت', READY: 'جاهزة', DELIVERED: 'جاهزة', CANCELLED: 'قبل الشحن' };
  const inv: Record<string, Dec> = { 'قبل الشحن': dec(0), 'في الطريق': dec(0), 'وصلت': dec(0), 'جاهزة': dec(0) };
  for (const p of perOrder) {
    const v = dec(p._sum.debitUsd).minus(dec(p._sum.creditUsd));
    const st = STAGE[catOf.get(p.orderId!) ?? 'PRE_SHIPPING']!;
    inv[st] = inv[st]!.plus(v);
  }
  const unallocated = await bal('UNALLOCATED_SHIPPING');
  const receivables = await bal('RECEIVABLE');
  const supplierAdv = await bal('SUPPLIER_ADVANCES');
  const empAdv = await bal('EMPLOYEE_ADVANCES');
  const payables = (await Promise.all((['AP_AUCTION', 'AP_SHIPPING', 'AP_CLEARANCE', 'AP_TRANSPORT', 'AP_OTHER'] as AccKey[]).map(bal))).reduce((s, v) => s.plus(v), dec(0)).neg();
  const accruedCustoms = (await bal('ACCRUED_CUSTOMS')).neg();
  const deposits = (await bal('CUSTOMER_DEPOSITS')).neg();
  const salaries = (await bal('SALARIES_PAYABLE')).neg();
  const cashUsd = sum(cash.map((c) => c.usd));
  const invTotal = sum(Object.values(inv)).plus(unallocated);
  const assets = cashUsd.plus(receivables).plus(invTotal).plus(supplierAdv).plus(empAdv);
  const liabilities = payables.plus(accruedCustoms).plus(deposits).plus(salaries);
  const profit = async (from: IsoDate) => (await incomeStatementRaw(from, today)).toFixed(2);
  const monthStart = `${today.slice(0, 7)}-01`;
  const yearStart = `${today.slice(0, 4)}-01-01`;
  const equityAccounts = (await Promise.all((['CAPITAL', 'DRAWINGS', 'RETAINED_EARNINGS', 'CURRENT_YEAR_PROFIT', 'OPENING_EQUITY'] as AccKey[]).map(bal))).reduce((s, v) => s.plus(v), dec(0)).neg();
  const rate = await rateForDate(today);
  return {
    asOf: new Date().toISOString(), rate,
    cash, cashTotalUsd: cashUsd.toFixed(2), receivables: receivables.toFixed(2),
    inventory: Object.fromEntries(Object.entries(inv).map(([k, v]) => [k, v.toFixed(2)])), unallocatedShipping: unallocated.toFixed(2), inventoryTotal: invTotal.toFixed(2),
    supplierAdvances: supplierAdv.toFixed(2), employeeAdvances: empAdv.toFixed(2),
    payables: payables.toFixed(2), accruedCustoms: accruedCustoms.toFixed(2), customerDeposits: deposits.toFixed(2), salariesPayable: salaries.toFixed(2),
    equity: equityAccounts.toFixed(2),
    profitToday: await profit(today), profitMonth: await profit(monthStart), profitYear: await profit(yearStart),
    totalAssets: assets.toFixed(2), totalLiabilities: liabilities.toFixed(2), netPosition: assets.minus(liabilities).toFixed(2),
  };
}

/** Net profit for a date range directly from the ledger (USD). */
export async function incomeStatementRaw(from: IsoDate, to: IsoDate): Promise<Dec> {
  const accs = await prisma.account.findMany({ where: { type: { in: ['REVENUE', 'COGS', 'EXPENSE'] } }, select: { id: true } });
  const r = await prisma.journalLine.aggregate({ where: { accountId: { in: accs.map((a) => a.id) }, entry: { businessDate: { gte: toDbDate(from), lte: toDbDate(to) }, NOT: { sourceType: 'YEAR_CLOSE' } } }, _sum: { debitUsd: true, creditUsd: true } });
  return dec(r._sum.creditUsd).minus(dec(r._sum.debitUsd));
}
