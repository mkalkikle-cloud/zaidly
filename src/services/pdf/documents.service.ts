import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { toWhatsAppNumber } from '@/domain/phone';
import QRCode from 'qrcode';
import { createHmac } from 'node:crypto';
import { prisma } from '@/lib/db';
import { Errors } from '@/lib/errors';
import { audit } from '../audit.service';
import { hasField, requirePermission, type Actor } from '../actor';
import { issueDocument } from '../sequence.service';
import { getSetting } from '../settings.service';
import { storage } from '../storage';
import { fontFaces, htmlToPdf } from './render';
import { amountInArabicWords } from '@/domain/arabic-words';
import { dec, formatMoney, formatNumber, type Currency } from '@/domain/money';
import { formatDate, formatDateTime, fromDbDate, todayTripoli, yearOf, type IsoDate } from '@/domain/dates';
import { customerStatement } from '../customers.service';

interface Company { nameAr: string; nameEn: string; address: string; phones: string[]; whatsapp: string; footerText: string; termsText: string; logoFileId: string | null }

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

let brandLogo: string | null | undefined;
/** Built-in brand logo (public/brand/logo-ar-color.png) used when no custom logo was uploaded in Settings. */
async function defaultLogo(): Promise<string | null> {
  if (brandLogo === undefined) {
    try {
      brandLogo = `data:image/png;base64,${(await readFile(join(process.cwd(), 'public', 'brand', 'logo-ar-color.png'))).toString('base64')}`;
    } catch {
      brandLogo = null;
    }
  }
  return brandLogo;
}

async function company(): Promise<{ c: Company; logo: string | null; builtIn: boolean }> {
  const c = await getSetting<Company>('company.profile');
  if (c.logoFileId) {
    const f = await prisma.storedFile.findUnique({ where: { id: c.logoFileId } });
    if (f) return { c, logo: `data:${f.mime};base64,${(await storage().get(f.storageKey)).toString('base64')}`, builtIn: false };
  }
  const logo = await defaultLogo();
  return { c, logo, builtIn: logo !== null };
}

export function trackingUrl(token: string) {
  return `${(process.env.TRACKING_URL ?? process.env.APP_URL ?? '').replace(/\/$/, '')}/track/${token}`;
}

async function shell(title: string, docNo: string | null, body: string, opts: { reprint?: boolean; cancelled?: boolean; qr?: string | null } = {}) {
  const { c, logo, builtIn } = await company();
  const qr = opts.qr ? await QRCode.toDataURL(opts.qr, { margin: 0, width: 110 }) : null;
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
${fontFaces()}
*{box-sizing:border-box} body{font-family:'Cairo',sans-serif;font-size:11px;color:#111;margin:0}
.hdr{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #485DDA;padding-bottom:8px;margin-bottom:10px}
.co h1{margin:0;font-size:20px;color:#485DDA} .co p{margin:1px 0;color:#444}
.doc{text-align:left} .doc h2{margin:0;font-size:16px} .doc .no{font-size:13px;font-weight:700;direction:ltr;unicode-bidi:isolate}
table{width:100%;border-collapse:collapse;margin:6px 0} th,td{border:1px solid #ccc;padding:4px 6px;text-align:right;vertical-align:top} th{background:#f3f4f6}
.num{direction:ltr;unicode-bidi:isolate;font-variant-numeric:tabular-nums;white-space:nowrap}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:4px 16px} .grid div span{color:#555}
.tot td{font-weight:700;background:#fafafa} .big{font-size:14px;font-weight:700}
.stamp{position:fixed;top:40%;left:20%;transform:rotate(-25deg);font-size:80px;color:rgba(185,28,28,.15);font-weight:700;z-index:0}
.foot{margin-top:14px;border-top:1px solid #ddd;padding-top:6px;color:#555;font-size:10px}
.sig{display:flex;justify-content:space-between;margin-top:40px} .sig div{width:40%;border-top:1px solid #333;text-align:center;padding-top:4px}
.qr{display:flex;align-items:center;gap:8px;margin-top:6px} .qr img{width:80px;height:80px}
</style></head><body>
${opts.reprint ? '<div class="stamp">نسخة</div>' : ''}${opts.cancelled ? '<div class="stamp">ملغاة</div>' : ''}
<div class="hdr"><div class="co" style="display:flex;gap:10px;align-items:center">${logo ? `<img src="${logo}" style="height:${builtIn ? 72 : 60}px">` : ''}<div>${builtIn ? '' : `<h1>${esc(c.nameAr)}</h1>`}<p><bdi dir="ltr">${esc(c.nameEn)}</bdi></p><p>${esc(c.address)}</p><p class="num">${esc(c.phones.join(' · '))}</p></div></div>
<div class="doc"><h2>${esc(title)}</h2>${docNo ? `<div class="no">${esc(docNo)}</div>` : ''}<div class="num">${formatDate(todayTripoli())}</div>${opts.reprint ? '<div style="color:#485DDA;font-weight:700">نسخة</div>' : ''}</div></div>
${body}
${qr ? `<div class="qr"><img src="${qr}"><div>امسح الرمز لمتابعة سيارتك<br><span class="num" style="font-size:9px">${esc(opts.qr)}</span></div></div>` : ''}
<div class="foot">${esc(c.footerText)}</div></body></html>`;
}

const m = (v: unknown, c: Currency) => `<span class="num">${esc(formatMoney(String(v ?? 0), c))}</span>`;

async function orderFull(id: string) {
  const o = await prisma.order.findUnique({
    where: { id },
    include: { customer: true, container: { include: { shippingLine: true } }, status: true, discounts: { where: { deletedAt: null, status: 'APPROVED' } }, fines: { where: { deletedAt: null, chargedTo: 'CUSTOMER', status: { not: 'WAIVED' } } } },
  });
  if (!o || o.deletedAt) throw Errors.notFound('الطلبية');
  const labels = new Map((await prisma.lookupItem.findMany({ where: { id: { in: [o.auctionId, o.makeId, o.portOfArrivalId, o.container?.portOfLoadingId, o.container?.portOfArrivalId].filter((x): x is string => !!x) } } })).map((l) => [l.id, l.labelAr]));
  const payments = await prisma.payment.findMany({ where: { deletedAt: null, OR: [{ orderId: id }, { allocations: { some: { orderId: id } } }] }, include: { allocations: { where: { orderId: id } } }, orderBy: { businessDate: 'asc' } });
  return { o, labels, payments };
}

function carBlock(o: Awaited<ReturnType<typeof orderFull>>['o'], labels: Map<string, string>) {
  return `<div class="grid">
<div><span>رقم الطلبية:</span> <b class="num">${esc(o.orderNo)}</b></div><div><span>العميل:</span> <b>${esc(o.customer?.name ?? '—')}</b> <span class="num">${esc(o.customer?.phone1 ?? '')}</span></div>
<div><span>السيارة:</span> ${esc(labels.get(o.makeId ?? '') ?? '')} ${esc(o.modelText ?? '')} <span class="num">${o.modelYear}</span></div><div><span>رقم الشاصي VIN:</span> <b class="num">${esc(o.vin)}</b></div>
<div><span>المزاد:</span> ${esc(labels.get(o.auctionId) ?? '')} — <span>لوت</span> <span class="num">${esc(o.lotNo)}</span></div><div><span>الحاوية:</span> <span class="num">${esc(o.container?.containerNo ?? '—')}</span> ${esc(o.container?.shippingLine?.name ?? '')}</div>
<div><span>ميناء الوصول:</span> ${esc(labels.get(o.portOfArrivalId ?? o.container?.portOfArrivalId ?? '') ?? '—')}</div><div><span>الحالة:</span> ${esc(o.status.nameAr)}</div></div>`;
}

export type DocKind = 'INVOICE' | 'PROFORMA' | 'DELIVERY_NOTE';

/** Sale invoice / proforma / delivery note for an order. Gapless numbering per type & year; reprints marked «نسخة». */
export async function orderDocument(actor: Actor, orderId: string, kind: DocKind): Promise<{ pdf: Buffer; docNo: string }> {
  requirePermission(actor, 'ORDERS', 'print');
  if (kind !== 'DELIVERY_NOTE' && !hasField(actor, 'balance.view')) throw Errors.forbidden('طباعة الفواتير');
  const { o, labels, payments } = await orderFull(orderId);
  if (kind === 'INVOICE' && o.saleStatus !== 'CONFIRMED') throw Errors.validation('أكد البيع قبل إصدار الفاتورة (أو اطبع فاتورة مبدئية).');
  if (!o.customerId) throw Errors.validation('حدد العميل أولاً.');
  const year = yearOf(kind === 'INVOICE' ? fromDbDate(o.saleBusinessDate)! : todayTripoli());
  const { doc, reprint } = await prisma.$transaction(async (tx) => {
    const r = await issueDocument(tx, kind, year, 'Order', orderId, actor.userId);
    await tx.issuedDocument.update({ where: { id: r.doc.id }, data: { printCount: { increment: 1 } } });
    await audit(tx, actor, { action: 'PRINT', module: 'ORDERS', entityType: 'Order', entityId: orderId, descriptionAr: `طباعة ${kind === 'INVOICE' ? 'فاتورة' : kind === 'PROFORMA' ? 'فاتورة مبدئية' : 'إذن تسليم'} ${r.doc.displayNo}${r.reprint ? ' (نسخة)' : ''}` });
    return r;
  });
  const cur = o.dealCurrency;
  const paid = dec(o.abPaid);
  const title = kind === 'INVOICE' ? 'فاتورة بيع' : kind === 'PROFORMA' ? 'فاتورة مبدئية' : 'إذن تسليم سيارة';
  let body = carBlock(o, labels);
  if (kind === 'DELIVERY_NOTE') {
    body += `<p style="margin-top:14px">أقرّ أنا المستلم الموقّع أدناه باستلام السيارة الموضحة بياناتها أعلاه بحالتها الراهنة بعد معاينتها.</p>
<table><tr><th>تاريخ التسليم</th><td class="num">${formatDate(todayTripoli())}</td><th>الموقع</th><td>${esc(o.currentLocationText ?? '')}</td></tr></table>
<div class="sig"><div>توقيع المستلم (العميل)</div><div>توقيع الموظف المسلّم</div></div>`;
  } else {
    body += `<table style="margin-top:10px"><tr><th>البيان</th><th>المبلغ</th></tr>
<tr><td>سعر البيع</td><td>${m(o.salePrice, cur)}</td></tr>
${o.discounts.map((d) => `<tr><td>خصم: ${esc(d.reason)}</td><td>− ${m(d.amount, cur)}</td></tr>`).join('')}
${o.fines.map((f) => `<tr><td>غرامة على العميل</td><td>${m(f.currency === cur ? f.amount : cur === 'USD' ? f.amountUsd : f.amountLyd, cur)}</td></tr>`).join('')}
<tr class="tot"><td>الإجمالي المستحق</td><td>${m(dec(o.wNet).plus(dec(o.customerFines)), cur)}</td></tr>
<tr><td>المدفوع</td><td>${m(paid, cur)}</td></tr>
<tr class="tot"><td class="big">المتبقي</td><td class="big">${m(o.acRemaining, cur)}</td></tr></table>
${payments.length ? `<table><tr><th>إيصال</th><th>التاريخ</th><th>المبلغ</th><th>بعملة الصفقة</th></tr>${payments.map((p) => `<tr><td class="num">${esc(p.receiptNo)}</td><td class="num">${formatDate(fromDbDate(p.businessDate))}</td><td>${m(p.amount, p.currency)}</td><td>${m(p.allocations.reduce((s, a) => s.plus(dec(a.amountInDealCurrency)), dec(0)).toFixed(2), cur)}</td></tr>`).join('')}</table>` : ''}
<p style="font-size:10px;color:#444">${esc((await getSetting<Company>('company.profile')).termsText)}</p>
<div class="sig"><div>توقيع العميل</div><div>الختم والتوقيع</div></div>`;
  }
  const html = await shell(title, doc.displayNo, body, { reprint, qr: o.trackingEnabled ? trackingUrl(o.trackingToken) : null });
  return { pdf: await htmlToPdf(html), docNo: doc.displayNo };
}

/** Payment receipt with the amount in Arabic words (LYD and USD). */
export async function receiptDocument(actor: Actor, paymentId: string) {
  requirePermission(actor, 'PAYMENTS', 'print');
  const p = await prisma.payment.findUnique({ where: { id: paymentId }, include: { customer: true, allocations: { include: { order: true } } } });
  if (!p) throw Errors.notFound('الدفعة');
  const issued = await prisma.issuedDocument.findFirst({ where: { entityType: 'Payment', entityId: paymentId } });
  const reprint = (issued?.printCount ?? 0) > 0;
  if (issued) await prisma.issuedDocument.update({ where: { id: issued.id }, data: { printCount: { increment: 1 } } });
  else await prisma.issuedDocument.create({ data: { id: crypto.randomUUID(), docType: 'RECEIPT', year: yearOf(fromDbDate(p.businessDate)!), number: Number(p.receiptNo.split('-').pop()), displayNo: p.receiptNo, entityType: 'Payment', entityId: paymentId, printCount: 1, issuedById: actor.userId } });
  await audit(prisma, actor, { action: 'PRINT', module: 'PAYMENTS', entityType: 'Payment', entityId: paymentId, descriptionAr: `طباعة إيصال ${p.receiptNo}${reprint ? ' (نسخة)' : ''}` });
  const method = p.paymentMethodId ? (await prisma.lookupItem.findUnique({ where: { id: p.paymentMethodId } }))?.labelAr : null;
  const box = await prisma.cashAccount.findUnique({ where: { id: p.cashAccountId } });
  const order = p.allocations[0]?.order ?? (p.orderId ? await prisma.order.findUnique({ where: { id: p.orderId } }) : null);
  const body = `<table>
<tr><th>${p.kind === 'REFUND' ? 'دُفع إلى' : 'استلمنا من'}</th><td><b>${esc(p.customer.name)}</b> <span class="num">${esc(p.customer.customerCode)}</span></td><th>التاريخ</th><td class="num">${formatDate(fromDbDate(p.businessDate))}</td></tr>
<tr><th>المبلغ</th><td class="big">${m(p.amount, p.currency)}</td><th>طريقة الدفع</th><td>${esc(method ?? '—')} — ${esc(box?.nameAr ?? '')}</td></tr>
<tr><th>المبلغ كتابةً</th><td colspan="3"><b>${esc(amountInArabicWords(p.amount.toString(), p.currency))}</b></td></tr>
<tr><th>المعادل</th><td colspan="3">${p.currency === 'USD' ? m(p.amountLyd, 'LYD') : m(p.amountUsd, 'USD')} — <span>بسعر صرف</span> <span class="num">${p.exchangeRate.toString()}</span> <span>د.ل/$</span></td></tr>
<tr><th>وذلك عن</th><td colspan="3">${order ? `السيارة <span class="num">${esc(order.orderNo)}</span> — VIN <span class="num">${esc(order.vin)}</span>` : 'دفعة مقدمة على الحساب'}${p.notes ? ` — ${esc(p.notes)}` : ''}</td></tr>
${order ? `<tr><th>المتبقي على السيارة</th><td colspan="3">${m(order.acRemaining, order.dealCurrency)}</td></tr>` : ''}
</table><div class="sig"><div>توقيع المستلم</div><div>توقيع ${p.kind === 'REFUND' ? 'العميل' : 'الدافع'}</div></div>`;
  const html = await shell(p.kind === 'REFUND' ? 'إيصال صرف (ردّ مبلغ)' : 'إيصال قبض', p.receiptNo, body, { reprint, cancelled: !!p.deletedAt, qr: order?.trackingEnabled ? trackingUrl(order.trackingToken) : null });
  return { pdf: await htmlToPdf(html), docNo: p.receiptNo };
}

export async function statementDocument(actor: Actor, customerId: string, from?: IsoDate, to?: IsoDate) {
  requirePermission(actor, 'CUSTOMERS', 'print');
  const st = await customerStatement(actor, customerId, from, to);
  await audit(prisma, actor, { action: 'PRINT', module: 'CUSTOMERS', entityType: 'Customer', entityId: customerId, descriptionAr: `طباعة كشف حساب ${st.customer.name}` });
  const body = `<div class="grid"><div><span>العميل:</span> <b>${esc(st.customer.name)}</b> <span class="num">${esc(st.customer.customerCode)}</span></div><div><span>الفترة:</span> <span class="num">${from ? formatDate(from) : 'البداية'} — ${to ? formatDate(to) : formatDate(todayTripoli())}</span></div></div>
<table><tr><th>التاريخ</th><th>القيد</th><th>البيان</th><th>الطلبية</th><th>مدين $</th><th>دائن $</th><th>الرصيد $</th></tr>
<tr><td colspan="6">الرصيد الافتتاحي</td><td class="num">${formatNumber(st.opening)}</td></tr>
${st.rows.map((r) => `<tr${r.reversal ? ' style="color:#777"' : ''}><td class="num">${formatDate(r.date)}</td><td class="num">${esc(r.entryNo)}</td><td>${esc(r.description)}</td><td class="num">${esc(r.orderNo ?? '')}</td><td class="num">${dec(r.debit).isZero() ? '' : formatNumber(r.debit)}</td><td class="num">${dec(r.credit).isZero() ? '' : formatNumber(r.credit)}</td><td class="num">${formatNumber(r.balance)}</td></tr>`).join('')}
<tr class="tot"><td colspan="6">الرصيد الختامي (موجب = مستحق على العميل)</td><td class="num">${formatNumber(st.closing)}</td></tr></table>`;
  return { pdf: await htmlToPdf(await shell('كشف حساب عميل', null, body)), docNo: null };
}

export async function manifestDocument(actor: Actor, containerId: string) {
  requirePermission(actor, 'CONTAINERS', 'print');
  const c = await prisma.container.findUnique({ where: { id: containerId }, include: { shippingLine: true, orders: { where: { deletedAt: null }, include: { customer: true, status: true }, orderBy: { orderNo: 'asc' } } } });
  if (!c) throw Errors.notFound('الحاوية');
  const labels = new Map((await prisma.lookupItem.findMany({ where: { id: { in: [c.portOfLoadingId, c.portOfArrivalId, c.statusId, ...c.orders.map((o) => o.makeId)].filter((x): x is string => !!x) } } })).map((l) => [l.id, l.labelAr]));
  const { doc, reprint } = await prisma.$transaction(async (tx) => issueDocument(tx, 'MANIFEST', yearOf(todayTripoli()), 'Container', containerId, actor.userId));
  await audit(prisma, actor, { action: 'PRINT', module: 'CONTAINERS', entityType: 'Container', entityId: containerId, descriptionAr: `طباعة بيان الحاوية ${c.containerNo}` });
  const body = `<div class="grid"><div><span>رقم الحاوية:</span> <b class="num">${esc(c.containerNo)}</b></div><div><span>رقم الحجز:</span> <span class="num">${esc(c.bookingNo ?? '—')}</span></div>
<div><span>خط الملاحة:</span> ${esc(c.shippingLine?.name ?? '—')}</div><div><span>الحالة:</span> ${esc(labels.get(c.statusId) ?? '')}</div>
<div><span>من:</span> ${esc(labels.get(c.portOfLoadingId ?? '') ?? '—')} <span>إلى:</span> ${esc(labels.get(c.portOfArrivalId ?? '') ?? '—')}</div><div><span>ETD / ETA:</span> <span class="num">${formatDate(fromDbDate(c.etd))} / ${formatDate(fromDbDate(c.eta))}</span></div></div>
<table><tr><th>#</th><th>الطلبية</th><th>السيارة</th><th>VIN</th><th>اللوت</th><th>العميل</th><th>الهاتف</th><th>الحالة</th></tr>
${c.orders.map((o, i) => `<tr><td class="num">${i + 1}</td><td class="num">${esc(o.orderNo)}</td><td>${esc(labels.get(o.makeId ?? '') ?? '')} ${esc(o.modelText ?? '')} <span class="num">${o.modelYear}</span></td><td class="num">${esc(o.vin)}</td><td class="num">${esc(o.lotNo)}</td><td>${esc(o.customer?.name ?? 'مخزون')}</td><td class="num">${esc(o.customer?.phone1 ?? '')}</td><td>${esc(o.status.nameAr)}</td></tr>`).join('')}
</table><p>عدد السيارات: <b class="num">${c.orders.length}</b></p>`;
  return { pdf: await htmlToPdf(await shell('بيان حاوية (Manifest)', doc.displayNo, body, { reprint }), { landscape: true }), docNo: doc.displayNo };
}

/** Generic table → PDF (any report or list export). */
export async function tablePdf(title: string, columns: Array<{ header: string; key: string; money?: Currency }>, rows: Array<Record<string, unknown>>, subtitle?: string) {
  const body = `${subtitle ? `<p>${esc(subtitle)}</p>` : ''}<table><tr>${columns.map((c) => `<th>${esc(c.header)}</th>`).join('')}</tr>
${rows.map((r) => `<tr>${columns.map((c) => `<td${c.money ? ' class="num"' : ''}>${c.money ? esc(formatNumber(String(r[c.key] ?? 0))) : esc(r[c.key])}</td>`).join('')}</tr>`).join('')}</table>
<p style="font-size:9px;color:#666">طُبع في <span class="num">${formatDateTime(new Date())}</span></p>`;
  return htmlToPdf(await shell(title, null, body), { landscape: columns.length > 7 });
}

// ─────────────── signed public links (WhatsApp sharing of a PDF) ───────────────

export function signDocLink(kind: string, id: string, days = 7): string {
  const exp = Math.floor(Date.now() / 1000) + days * 86400;
  const payload = `${kind}.${id}.${exp}`;
  const sig = createHmac('sha256', process.env.SESSION_SECRET ?? '').update(payload).digest('base64url').slice(0, 32);
  return `${(process.env.APP_URL ?? '').replace(/\/$/, '')}/api/documents/public?d=${encodeURIComponent(`${payload}.${sig}`)}`;
}

export function verifyDocLink(d: string): { kind: string; id: string } | null {
  const parts = d.split('.');
  if (parts.length !== 4) return null;
  const [kind, id, exp, sig] = parts as [string, string, string, string];
  const expect = createHmac('sha256', process.env.SESSION_SECRET ?? '').update(`${kind}.${id}.${exp}`).digest('base64url').slice(0, 32);
  if (expect !== sig || Number(exp) < Date.now() / 1000) return null;
  return { kind, id };
}

export function whatsappLink(phone: string | null | undefined, text: string) {
  return `https://wa.me/${toWhatsAppNumber(phone)}?text=${encodeURIComponent(text)}`;
}

export { formatDateTime };
