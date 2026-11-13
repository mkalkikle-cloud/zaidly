import { beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase } from '../helpers/db';
import { makeUser } from '../helpers/actors';
import { goldenOrder, makeContainer } from '../helpers/fixtures';
import { prisma } from '@/lib/db';
import { createBackup, restoreBackup, listBackups } from '@/services/backup.service';
import { publicTracking, lookupByVin, publicPhoto, setTracking } from '@/services/tracking.service';
import { createCustomer } from '@/services/customers.service';
import { createPayment } from '@/services/payments.service';
import { uploadPhoto } from '@/services/photos.service';
import { orderDocument, receiptDocument, manifestDocument } from '@/services/pdf/documents.service';
import { closeBrowser } from '@/services/pdf/render';
import { setRate } from '@/services/settings.service';
import { trialBalance } from '@/services/accounting/engine';
import { confirmSale } from '@/services/orders.service';
import sharp from 'sharp';
import type { Actor } from '@/services/actor';

let admin: Actor;
let orderId = '';
let token = '';

describe('tracking page security', () => {
  beforeAll(async () => {
    await freshDatabase();
    admin = await makeUser('ADMIN');
    await setRate(admin, { effectiveDate: '2026-01-01', rate: '6.5' });
    const { customer } = await createCustomer(admin, { name: 'أحمد محمد', phone1: '0912345678' });
    const c = await makeContainer(admin, 'MSKU1234567', '1800');
    const o = await goldenOrder(admin, { containerId: c.id, customerId: customer.id });
    orderId = o.id;
    token = o.trackingToken;
    const usdBox = (await prisma.cashAccount.findFirstOrThrow({ where: { currency: 'USD' } })).id;
    await createPayment(admin, { customerId: customer.id, orderId, businessDate: '2026-11-02', amount: '5000', currency: 'USD', cashAccountId: usdBox, exchangeRate: '6.5' });
    const img = await sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 200, g: 30, b: 30 } } }).jpeg().toBuffer();
    await uploadPhoto(admin, { ownerType: 'ORDER', ownerId: orderId, stage: 'AUCTION', buffer: img, visibleToCustomer: true });
    await uploadPhoto(admin, { ownerType: 'ORDER', ownerId: orderId, stage: 'YARD', buffer: img, visibleToCustomer: false });
  });

  it('token is long and random; invalid token → null (404)', async () => {
    expect(token.length).toBeGreaterThanOrEqual(43);
    expect(await publicTracking('x'.repeat(43), { ip: '1.1.1.1', userAgent: 't' })).toBeNull();
    expect(await publicTracking(orderId, { ip: '1.1.1.1', userAgent: 't' })).toBeNull(); // order id is not a token
  });

  it('shows customer data but never cost/profit/notes; hidden photos excluded; view logged', async () => {
    const t = await publicTracking(token, { ip: '2.2.2.2', userAgent: 'phone' });
    expect(t).not.toBeNull();
    const json = JSON.stringify(t);
    for (const forbidden of ['vTotalCost', 'xProfitUsd', 'kBid', 'internalNotes', 'nUsTotal', 'yMargin', 'rCustoms', '10230', '1270', 'amountUsd', 'supplier']) expect(json).not.toContain(forbidden);
    expect(t!.customerName).toBe('أحمد محمد');
    expect(t!.container!.number).toBe('MSKU1234567');
    expect(t!.money!.remaining).toBe('6500.00');
    expect(t!.photos).toHaveLength(1);
    const hidden = await prisma.photo.findFirstOrThrow({ where: { ownerId: orderId, visibleToCustomer: false } });
    await expect(publicPhoto(token, hidden.id)).rejects.toThrow();
    expect(await prisma.trackingView.count({ where: { orderId } })).toBeGreaterThan(0);
  });

  it('admin can hide the balance/price, disable or regenerate the link', async () => {
    await setTracking(admin, orderId, { hideBalance: true, hidePrice: true });
    expect((await publicTracking(token, { ip: null, userAgent: null }))!.money).toBeNull();
    const r = await setTracking(admin, orderId, { regenerate: true });
    expect(await publicTracking(token, { ip: null, userAgent: null })).toBeNull();
    token = r.token;
    await setTracking(admin, orderId, { enabled: false });
    expect(await publicTracking(token, { ip: null, userAgent: null })).toBeNull();
    await setTracking(admin, orderId, { enabled: true, hideBalance: false, hidePrice: false });
  });

  it('VIN lookup requires the right last-4 phone digits and is rate limited', async () => {
    await expect(lookupByVin('1HGCV1F30LA000000', '0000', '9.9.9.9')).rejects.toThrow(/لم نتمكن/);
    expect(await lookupByVin('1HGCV1F30LA000000', '5678', '9.9.9.8')).toBe(token);
    for (let i = 0; i < 4; i++) await lookupByVin('1HGCV1F30LA000000', '1111', '7.7.7.7').catch(() => undefined);
    await expect(lookupByVin('1HGCV1F30LA000000', '5678', '7.7.7.7')).rejects.toThrow(/محاولات كثيرة/);
  });
});

describe('PDF documents (Arabic, gapless numbering, reprint)', () => {
  it('renders invoice, receipt and manifest; reprint keeps the same number', async () => {
    const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    await confirmSale(admin, orderId, { businessDate: '2026-11-10', version: o.version });
    const a = await orderDocument(admin, orderId, 'INVOICE');
    expect(a.pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(a.docNo).toBe('INV-2026-00001');
    const b = await orderDocument(admin, orderId, 'INVOICE');
    expect(b.docNo).toBe('INV-2026-00001');
    expect((await prisma.issuedDocument.findFirstOrThrow({ where: { displayNo: 'INV-2026-00001' } })).printCount).toBe(2);
    const p = await prisma.payment.findFirstOrThrow({ where: { orderId } });
    const r = await receiptDocument(admin, p.id);
    expect(r.pdf.length).toBeGreaterThan(5000);
    const m = await manifestDocument(admin, o.containerId!);
    expect(m.docNo).toBe('MF-2026-00001');
    const { writeFileSync } = await import('node:fs');
    writeFileSync('/tmp/test-invoice.pdf', a.pdf);
    writeFileSync('/tmp/test-receipt.pdf', r.pdf);
    await closeBrowser();
  }, 120000);
});

describe('backup & restore', () => {
  it('create backup → change data → restore → exact previous state', async () => {
    const admin2 = await makeUser('ADMIN');
    const before = { orders: await prisma.order.count(), payments: await prisma.payment.count(), lines: await prisma.journalLine.count(), customer: (await prisma.customer.findFirstOrThrow()).name };
    const b = await createBackup(admin2, 'MANUAL');
    expect(b.status).toBe('SUCCESS');
    await prisma.customer.updateMany({ data: { name: 'تم التغيير' } });
    const { customer } = await createCustomer(admin2, { name: 'عميل بعد النسخة' });
    expect(customer).toBeTruthy();
    await expect(restoreBackup(admin2, b.id, 'خطأ')).rejects.toThrow();
    const r = await restoreBackup(admin2, b.id, 'استرجاع');
    expect(r.safety).toMatch(/safety/);
    expect(await prisma.order.count()).toBe(before.orders);
    expect(await prisma.payment.count()).toBe(before.payments);
    expect(await prisma.journalLine.count()).toBe(before.lines);
    expect((await prisma.customer.findFirstOrThrow({ orderBy: { createdAt: 'asc' } })).name).toBe(before.customer);
    expect(await prisma.customer.count({ where: { name: 'عميل بعد النسخة' } })).toBe(0);
    expect((await trialBalance(prisma)).balanced).toBe(true);
    // the audit trigger survived the restore and the restore itself is logged
    await expect(prisma.auditLog.deleteMany({})).rejects.toThrow(/append-only/);
    expect(await prisma.auditLog.count({ where: { action: 'RESTORE_BACKUP' } })).toBe(1);
    const sales = await makeUser('SALES');
    await expect(restoreBackup(sales, b.id, 'استرجاع')).rejects.toThrow(/صلاحية/);
    expect((await listBackups(admin2)).rows.length).toBeGreaterThanOrEqual(2);
  }, 120000);
});
