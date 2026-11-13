/**
 * Ledger projections: each function returns the journal entries a source document SHOULD have, given its current state.
 * syncSource() then makes the ledger match (see ACCOUNTING_RULES.md).
 */
import type { Currency, SupplierType } from '@prisma/client';
import type { Tx } from '@/lib/db';
import { dec, round2, sum, type Dec } from '@/domain/money';
import { fromDbDate, type IsoDate } from '@/domain/dates';
import type { AccKey } from '@/domain/seed-data';
import { accountId, syncSource, type PostingDoc, type PostingLine } from '../accounting/engine';
import type { Actor } from '../actor';

const PAYABLE_BY_TYPE: Record<SupplierType, AccKey> = {
  AUCTION: 'AP_AUCTION', SHIPPING_LINE: 'AP_SHIPPING', CLEARANCE_AGENT: 'AP_CLEARANCE', TRANSPORTER: 'AP_TRANSPORT', OTHER: 'AP_OTHER',
};

export async function payableKey(tx: Tx, supplierId: string): Promise<AccKey> {
  const s = await tx.supplier.findUniqueOrThrow({ where: { id: supplierId } });
  return PAYABLE_BY_TYPE[s.supplierType];
}

/** Credit side of a company cost: supplier payable or cash box (both at the transaction's own rate). */
async function settlementCredit(tx: Tx, x: { settlement: 'PAYABLE' | 'CASH'; supplierId: string | null; cashAccountId: string | null; amount: Dec | string; currency: Currency; exchangeRate: Dec | string; amountUsd: Dec | string; amountLyd: Dec | string }, memo: string): Promise<PostingLine> {
  if (x.settlement === 'CASH') {
    const ca = await tx.cashAccount.findUniqueOrThrow({ where: { id: x.cashAccountId! } });
    // cash pays in the box currency: convert when the cost currency differs from the box currency
    const amt = ca.currency === x.currency ? dec(x.amount) : ca.currency === 'USD' ? dec(x.amountUsd) : dec(x.amountLyd);
    return { account: { id: ca.glAccountId }, credit: x.amountUsd, currency: ca.currency, amountOriginal: amt, rate: x.exchangeRate, amountLyd: x.amountLyd, cashAccountId: ca.id, memo };
  }
  return { account: await payableKey(tx, x.supplierId!), credit: x.amountUsd, currency: x.currency, amountOriginal: x.amount, rate: x.exchangeRate, amountLyd: x.amountLyd, supplierId: x.supplierId, memo };
}

const COST_LABEL: Record<string, string> = {
  BID: 'سعر المزايدة', AUCTION_FEE: 'رسوم المزاد', US_TOWING: 'سحب داخلي أمريكا', CUSTOMS_ACTUAL: 'جمارك فعلية',
  PORT_CLEARANCE: 'ميناء وتخليص', LOCAL_TRANSPORT: 'نقل محلي', REPAIR: 'إصلاح / صيانة',
};

// ─────────────── P-01: order cost entries ───────────────
export async function syncCostEntry(tx: Tx, actor: Actor | null, costId: string): Promise<void> {
  const c = await tx.orderCostEntry.findUniqueOrThrow({ where: { id: costId }, include: { order: true } });
  const docs: PostingDoc[] = [];
  if (!c.deletedAt && !c.order.deletedAt && dec(c.amountUsd).gt(0)) {
    const memo = `${COST_LABEL[c.costType]} — ${c.order.orderNo}`;
    docs.push({
      businessDate: fromDbDate(c.businessDate)!, descriptionAr: memo,
      lines: [
        { account: 'INVENTORY', debit: c.amountUsd, currency: c.currency, amountOriginal: c.amount, rate: c.exchangeRate, amountLyd: c.amountLyd, orderId: c.orderId, memo },
        await settlementCredit(tx, c, memo),
      ],
    });
  }
  const prevSuppliers = await tx.journalLine.findMany({ where: { entry: { sourceType: 'ORDER_COST', sourceId: costId, isActive: true }, supplierId: { not: null } }, select: { supplierId: true } });
  await syncSource(tx, actor, 'ORDER_COST', costId, docs);
  await syncSuppliersFx(tx, actor, [c.supplierId, ...prevSuppliers.map((p) => p.supplierId)]);
}

/** Re-evaluate realized FX for suppliers whose LYD payables may have been touched. */
export async function syncSuppliersFx(tx: Tx, actor: Actor | null, ids: Array<string | null>) {
  const { syncSupplierFx } = await import('../suppliers.service');
  for (const id of new Set(ids.filter((x): x is string => !!x))) await syncSupplierFx(tx, actor, id);
}

// ─────────────── P-06: customs estimate accrual ───────────────
export async function syncCustomsEstimate(tx: Tx, actor: Actor | null, orderId: string): Promise<void> {
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
  const docs: PostingDoc[] = [];
  if (!o.deletedAt && o.customsMode === 'ESTIMATE' && dec(o.rCustoms).gt(0)) {
    const rate = o.saleRateSnapshot ?? '6.5';
    const memo = `جمارك تقديرية ${dec(o.customsRateSnapshot).times(100).toFixed(2)}% — ${o.orderNo}`;
    docs.push({
      businessDate: fromDbDate(o.purchaseDate)!, descriptionAr: memo,
      lines: [
        { account: 'INVENTORY', debit: o.rCustoms, currency: 'USD', amountOriginal: o.rCustoms, rate, orderId, memo },
        { account: 'ACCRUED_CUSTOMS', credit: o.rCustoms, currency: 'USD', amountOriginal: o.rCustoms, rate, orderId, memo },
      ],
    });
  }
  await syncSource(tx, actor, 'ORDER_CUSTOMS', orderId, docs);
}

// ─────────────── P-04: container shipping cost ───────────────
export async function syncContainerCost(tx: Tx, actor: Actor | null, containerId: string): Promise<void> {
  const c = await tx.container.findUniqueOrThrow({ where: { id: containerId } });
  const docs: PostingDoc[] = [];
  if (!c.deletedAt && dec(c.amountUsd).gt(0) && c.shippingLineSupplierId) {
    const memo = `تكلفة شحن الحاوية ${c.containerNo}`;
    docs.push({
      businessDate: fromDbDate(c.costBusinessDate ?? c.createdAt)!, descriptionAr: memo,
      lines: [
        { account: 'UNALLOCATED_SHIPPING', debit: c.amountUsd, currency: c.currency, amountOriginal: c.totalShippingCost, rate: c.exchangeRate, amountLyd: c.amountLyd, containerId, memo },
        { account: 'AP_SHIPPING', credit: c.amountUsd, currency: c.currency, amountOriginal: c.totalShippingCost, rate: c.exchangeRate, amountLyd: c.amountLyd, supplierId: c.shippingLineSupplierId, containerId, memo },
      ],
    });
  }
  await syncSource(tx, actor, 'CONTAINER_COST', containerId, docs);
}

// ─────────────── P-05 / P-09: allocation of container cost + container fines to cars ───────────────
export async function syncContainerAllocation(tx: Tx, actor: Actor | null, containerId: string, fineShares: Map<string, Map<string, Dec>>): Promise<void> {
  const c = await tx.container.findUniqueOrThrow({ where: { id: containerId }, include: { allocations: { include: { order: true } } } });
  const docs: PostingDoc[] = [];
  const allocs = c.allocations.filter((a) => !a.order.deletedAt);
  if (!c.deletedAt && allocs.length > 0) {
    const shipping = allocs.filter((a) => dec(a.amountUsd).gt(0));
    if (shipping.length && c.shippingLineSupplierId) {
      const memo = `توزيع شحن الحاوية ${c.containerNo} على ${allocs.length} سيارة`;
      const total = sum(shipping.map((a) => a.amountUsd));
      docs.push({
        businessDate: fromDbDate(c.costBusinessDate ?? c.createdAt)!, descriptionAr: memo,
        lines: [
          ...shipping.map((a) => ({ account: 'INVENTORY' as const, debit: a.amountUsd, currency: 'USD' as const, amountOriginal: a.amountUsd, rate: c.exchangeRate, orderId: a.orderId, containerId, memo: `حصة الشحن — ${a.order.orderNo}` })),
          { account: 'UNALLOCATED_SHIPPING', credit: total, currency: 'USD', amountOriginal: total, rate: c.exchangeRate, containerId, memo },
        ],
      });
    }
    for (const [fineId, shares] of fineShares) {
      const fine = await tx.fine.findUniqueOrThrow({ where: { id: fineId } });
      const total = sum([...shares.values()]);
      if (total.isZero()) continue;
      const memo = `توزيع غرامة الحاوية ${c.containerNo} على السيارات`;
      docs.push({
        businessDate: fromDbDate(fine.businessDate)!, descriptionAr: memo,
        lines: [
          ...[...shares.entries()].filter(([, v]) => v.gt(0)).map(([orderId, v]) => ({ account: 'INVENTORY' as const, debit: v, currency: 'USD' as const, amountOriginal: v, rate: fine.exchangeRate, orderId, containerId, memo })),
          { account: 'UNALLOCATED_SHIPPING', credit: total, currency: 'USD', amountOriginal: total, rate: fine.exchangeRate, containerId, memo },
        ],
      });
    }
  }
  await syncSource(tx, actor, 'CONTAINER_ALLOC', containerId, docs);
}

// ─────────────── P-08 / P-09 / P-16: fines ───────────────
export async function syncFine(tx: Tx, actor: Actor | null, fineId: string): Promise<void> {
  const f = await tx.fine.findUniqueOrThrow({ where: { id: fineId }, include: { order: true, container: true } });
  const docs: PostingDoc[] = [];
  const active = !f.deletedAt && f.status !== 'WAIVED' && !(f.order?.deletedAt) && !(f.container?.deletedAt);
  if (active && dec(f.amountUsd).gt(0)) {
    const date = fromDbDate(f.businessDate)!;
    const ref = f.order ? f.order.orderNo : `الحاوية ${f.container!.containerNo}`;
    if (f.chargedTo === 'CUSTOMER') {
      const o = f.order!;
      const inDeal = o.dealCurrency === f.currency ? dec(f.amount) : o.dealCurrency === 'USD' ? dec(f.amountUsd) : dec(f.amountLyd);
      const memo = `غرامة على العميل — ${ref}`;
      if (!o.customerId) throw new Error('CUSTOMER_FINE_NO_CUSTOMER');
      docs.push({
        businessDate: date, descriptionAr: memo,
        lines: [
          { account: 'RECEIVABLE', debit: f.amountUsd, currency: o.dealCurrency, amountOriginal: inDeal, rate: f.exchangeRate, amountLyd: f.amountLyd, customerId: o.customerId, orderId: o.id, memo },
          { account: 'FINE_INCOME', credit: f.amountUsd, currency: f.currency, amountOriginal: f.amount, rate: f.exchangeRate, amountLyd: f.amountLyd, orderId: o.id, memo },
        ],
      });
    } else {
      const memo = `غرامة على الشركة — ${ref}`;
      const debit: PostingLine = f.orderId
        ? { account: 'INVENTORY', debit: f.amountUsd, currency: f.currency, amountOriginal: f.amount, rate: f.exchangeRate, amountLyd: f.amountLyd, orderId: f.orderId, memo }
        : { account: 'UNALLOCATED_SHIPPING', debit: f.amountUsd, currency: f.currency, amountOriginal: f.amount, rate: f.exchangeRate, amountLyd: f.amountLyd, containerId: f.containerId, memo };
      docs.push({ businessDate: date, descriptionAr: memo, lines: [debit, await settlementCredit(tx, f, memo)] });
    }
  }
  await syncSource(tx, actor, 'FINE', fineId, docs);
  if (f.supplierId) await syncSuppliersFx(tx, actor, [f.supplierId]);
}

// ─────────────── P-10 / P-11 / P-22: customer payments & refunds ───────────────
async function orderCustomerAccount(tx: Tx, orderId: string, date: IsoDate): Promise<AccKey> {
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
  const sold = o.saleStatus === 'CONFIRMED' && !o.deletedAt && o.saleBusinessDate && fromDbDate(o.saleBusinessDate)! <= date;
  return sold ? 'RECEIVABLE' : 'CUSTOMER_DEPOSITS';
}

export async function syncPayment(tx: Tx, actor: Actor | null, paymentId: string): Promise<void> {
  const p = await tx.payment.findUniqueOrThrow({ where: { id: paymentId }, include: { allocations: true } });
  const docs: PostingDoc[] = [];
  if (!p.deletedAt) {
    const date = fromDbDate(p.businessDate)!;
    const ca = await tx.cashAccount.findUniqueOrThrow({ where: { id: p.cashAccountId } });
    const cashAmt = ca.currency === p.currency ? dec(p.amount) : ca.currency === 'USD' ? dec(p.amountUsd) : dec(p.amountLyd);
    const isRefund = p.kind === 'REFUND';
    const memo = `${isRefund ? 'ردّ مبلغ للعميل' : 'دفعة من العميل'} — إيصال ${p.receiptNo}`;
    const cash: PostingLine = { account: { id: ca.glAccountId }, [isRefund ? 'credit' : 'debit']: p.amountUsd, currency: ca.currency, amountOriginal: cashAmt, rate: p.exchangeRate, amountLyd: p.amountLyd, cashAccountId: ca.id, memo } as PostingLine;
    const sameDay = p.allocations.filter((a) => fromDbDate(a.businessDate)! <= date);
    const later = p.allocations.filter((a) => fromDbDate(a.businessDate)! > date);
    const counter: PostingLine[] = [];
    let allocatedUsd = dec(0);
    for (const a of sameDay) {
      const o = await tx.order.findUniqueOrThrow({ where: { id: a.orderId } });
      counter.push({
        account: await orderCustomerAccount(tx, a.orderId, date), [isRefund ? 'debit' : 'credit']: a.amountUsd, currency: o.dealCurrency, amountOriginal: a.amountInDealCurrency,
        rate: p.exchangeRate, amountLyd: a.amountLyd, customerId: p.customerId, orderId: a.orderId, memo,
      } as PostingLine);
      allocatedUsd = allocatedUsd.plus(dec(a.amountUsd));
    }
    const rest = round2(dec(p.amountUsd).minus(allocatedUsd));
    if (rest.gt(0)) {
      const restOrig = p.currency === 'USD' ? rest : round2(dec(p.amount).minus(sum(sameDay.map((a) => a.amount))));
      counter.push({ account: 'CUSTOMER_DEPOSITS', [isRefund ? 'debit' : 'credit']: rest, currency: p.currency, amountOriginal: restOrig, rate: p.exchangeRate, customerId: p.customerId, memo: `${memo} (غير مخصص)` } as PostingLine);
    }
    docs.push({ businessDate: date, descriptionAr: memo, lines: [cash, ...counter] });
    for (const a of later) {
      const adate = fromDbDate(a.businessDate)!;
      const o = await tx.order.findUniqueOrThrow({ where: { id: a.orderId } });
      const m2 = `تخصيص دفعة ${p.receiptNo} للطلبية ${o.orderNo}`;
      docs.push({
        businessDate: adate, descriptionAr: m2,
        lines: [
          { account: 'CUSTOMER_DEPOSITS', debit: a.amountUsd, currency: p.currency, amountOriginal: a.amount, rate: p.exchangeRate, customerId: p.customerId, memo: m2 },
          { account: await orderCustomerAccount(tx, a.orderId, adate), credit: a.amountUsd, currency: o.dealCurrency, amountOriginal: a.amountInDealCurrency, rate: p.exchangeRate, amountLyd: a.amountLyd, customerId: p.customerId, orderId: a.orderId, memo: m2 },
        ],
      });
    }
  }
  await syncSource(tx, actor, 'PAYMENT', paymentId, docs);
}

// ─────────────── P-12 … P-15, P-28: sale recognition, COGS, deposit application, discounts, commission ───────────────
export async function syncSale(tx: Tx, actor: Actor | null, orderId: string): Promise<void> {
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { discounts: { where: { status: 'APPROVED', deletedAt: null } }, salesEmployee: true } });
  const docs: PostingDoc[] = [];
  if (!o.deletedAt && o.saleStatus === 'CONFIRMED' && o.saleBusinessDate && o.customerId) {
    const saleDate = fromDbDate(o.saleBusinessDate)!;
    const cur = o.dealCurrency;
    const rate = dec(o.saleRateSnapshot ?? '1');
    const toUsd = (x: Dec) => (cur === 'USD' ? round2(x) : round2(x.div(rate)));
    const W = dec(o.salePrice);
    const discAtSale = o.discounts.filter((d) => fromDbDate(d.businessDate)! <= saleDate);
    const discLater = o.discounts.filter((d) => fromDbDate(d.businessDate)! > saleDate);
    const D = sum(discAtSale.map((d) => d.amount));
    const Wusd = toUsd(W);
    const Dusd = toUsd(D);
    const memo = `بيع السيارة ${o.orderNo}`;
    const cust = { customerId: o.customerId, orderId };
    docs.push({
      businessDate: saleDate, descriptionAr: memo,
      lines: [
        { account: 'RECEIVABLE', debit: Wusd.minus(Dusd), currency: cur, amountOriginal: W.minus(D), rate, ...cust, memo },
        { account: 'SALES_DISCOUNTS', debit: Dusd, currency: cur, amountOriginal: D, rate, orderId, memo: 'خصم معتمد' },
        { account: 'SALES', credit: Wusd, currency: cur, amountOriginal: W, rate, orderId, memo },
      ],
    });
    for (const d of discLater) {
      const m = `خصم معتمد بعد البيع — ${o.orderNo}`;
      const du = toUsd(dec(d.amount));
      docs.push({ businessDate: fromDbDate(d.businessDate)!, descriptionAr: m, lines: [
        { account: 'SALES_DISCOUNTS', debit: du, currency: cur, amountOriginal: d.amount, rate, orderId, memo: m },
        { account: 'RECEIVABLE', credit: du, currency: cur, amountOriginal: d.amount, rate, ...cust, memo: m },
      ] });
    }
    // COGS: move every inventory amount of this car to COGS, at max(its date, sale date)  → inventory + COGS = V
    const invId = await accountId(tx, 'INVENTORY');
    const inv = await tx.journalLine.findMany({ where: { accountId: invId, orderId, entry: { NOT: { sourceType: 'ORDER_SALE' } } }, select: { debitUsd: true, creditUsd: true, entry: { select: { businessDate: true } } } });
    const byDate = new Map<IsoDate, Dec>();
    for (const l of inv) {
      const d0 = fromDbDate(l.entry.businessDate)!;
      const d = d0 < saleDate ? saleDate : d0;
      byDate.set(d, (byDate.get(d) ?? dec(0)).plus(dec(l.debitUsd)).minus(dec(l.creditUsd)));
    }
    for (const [d, amt] of [...byDate.entries()].sort()) {
      if (amt.isZero()) continue;
      const m = `تكلفة السيارة المباعة ${o.orderNo}`;
      const pos = amt.gt(0);
      docs.push({ businessDate: d, descriptionAr: m, lines: [
        { account: 'COGS', [pos ? 'debit' : 'credit']: amt.abs(), currency: 'USD', amountOriginal: amt.abs(), rate, orderId, memo: m } as PostingLine,
        { account: 'INVENTORY', [pos ? 'credit' : 'debit']: amt.abs(), currency: 'USD', amountOriginal: amt.abs(), rate, orderId, memo: m } as PostingLine,
      ] });
    }
    // Apply order-level deposits received before the sale date to the receivable
    const depId = await accountId(tx, 'CUSTOMER_DEPOSITS');
    const dep = await tx.journalLine.findMany({ where: { accountId: depId, orderId, entry: { businessDate: { lte: o.saleBusinessDate }, NOT: { sourceType: 'ORDER_SALE' } } }, select: { debitUsd: true, creditUsd: true, amountOriginal: true } });
    let depNative = dec(0);
    let depUsd = dec(0);
    for (const l of dep) {
      const cr = dec(l.creditUsd).gt(0);
      depNative = cr ? depNative.plus(dec(l.amountOriginal)) : depNative.minus(dec(l.amountOriginal));
      depUsd = depUsd.plus(dec(l.creditUsd)).minus(dec(l.debitUsd));
    }
    if (depNative.gt(0) && depUsd.gt(0)) {
      const recvNative = W.minus(D);
      const applyNative = depNative.lt(recvNative) ? depNative : recvNative;
      const applyUsd = applyNative.eq(depNative) ? depUsd : round2(depUsd.times(applyNative).div(depNative));
      if (applyNative.gt(0)) {
        const m = `تسوية العربون مع ذمة البيع — ${o.orderNo}`;
        docs.push({ businessDate: saleDate, descriptionAr: m, lines: [
          { account: 'CUSTOMER_DEPOSITS', debit: applyUsd, currency: cur, amountOriginal: applyNative, rate, ...cust, memo: m },
          { account: 'RECEIVABLE', credit: applyUsd, currency: cur, amountOriginal: applyNative, rate, ...cust, memo: m },
        ] });
      }
    }
    // Commission per car sold (optional per employee)
    const emp = o.salesEmployee;
    if (emp && !emp.deletedAt && emp.commissionAmount && dec(emp.commissionAmount).gt(0)) {
      const cc = emp.commissionCurrency ?? 'USD';
      const camt = dec(emp.commissionAmount);
      const cusd = cc === 'USD' ? camt : round2(camt.div(rate.gt(1) ? rate : dec(o.saleRateSnapshot ?? '6.5')));
      const m = `عمولة بيع ${o.orderNo} — ${emp.fullName}`;
      docs.push({ businessDate: saleDate, descriptionAr: m, lines: [
        { account: 'COMMISSIONS', debit: cusd, currency: cc, amountOriginal: camt, rate, employeeId: emp.id, memo: m },
        { account: 'SALARIES_PAYABLE', credit: cusd, currency: cc, amountOriginal: camt, rate, employeeId: emp.id, memo: m },
      ] });
    }
  }
  await syncSource(tx, actor, 'ORDER_SALE', orderId, docs);
}

// ─────────────── P-21: realized FX on LYD-denominated customer balances of an order ───────────────
export async function syncOrderFx(tx: Tx, actor: Actor | null, orderId: string): Promise<void> {
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
  const docs: PostingDoc[] = [];
  if (!o.deletedAt && o.customerId) {
    for (const key of ['RECEIVABLE', 'CUSTOMER_DEPOSITS'] as const) {
      const id = await accountId(tx, key);
      const lines = await tx.journalLine.findMany({
        where: { accountId: id, orderId, currency: 'LYD', entry: { NOT: { sourceType: 'ORDER_FX' } } },
        select: { debitUsd: true, creditUsd: true, amountOriginal: true, entry: { select: { businessDate: true } } },
      });
      if (!lines.length) continue;
      let native = dec(0);
      let usd = dec(0);
      let last: IsoDate = '0000-00-00';
      for (const l of lines) {
        const deb = dec(l.debitUsd).gt(0);
        native = deb ? native.plus(dec(l.amountOriginal)) : native.minus(dec(l.amountOriginal));
        usd = usd.plus(dec(l.debitUsd)).minus(dec(l.creditUsd));
        const d = fromDbDate(l.entry.businessDate)!;
        if (d > last) last = d;
      }
      if (native.isZero() && !usd.isZero()) {
        const m = `فرق عملة محقق عند تسوية رصيد ${o.orderNo}`;
        const loss = usd.gt(0); // debit residue in an asset/liability that should be zero → loss
        docs.push({ businessDate: last, descriptionAr: m, lines: [
          { account: key, [loss ? 'credit' : 'debit']: usd.abs(), currency: 'LYD', amountOriginal: '0', rate: o.saleRateSnapshot ?? '1', amountLyd: '0', customerId: o.customerId, orderId, memo: m } as PostingLine,
          { account: loss ? 'FX_LOSS' : 'FX_GAIN', [loss ? 'debit' : 'credit']: usd.abs(), currency: 'USD', amountOriginal: usd.abs(), rate: o.saleRateSnapshot ?? '1', memo: m } as PostingLine,
        ] });
      }
    }
  }
  await syncSource(tx, actor, 'ORDER_FX', orderId, docs);
}
