import { beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { freshDatabase } from '../helpers/db';
import { makeUser } from '../helpers/actors';
import { goldenOrder, makeContainer, vin } from '../helpers/fixtures';
import { prisma } from '@/lib/db';
import type { Actor } from '@/services/actor';
import { createCustomer } from '@/services/customers.service';
import { createPayment } from '@/services/payments.service';
import { uploadPhoto } from '@/services/photos.service';
import { setRate } from '@/services/settings.service';
import { confirmSale } from '@/services/orders.service';
import { createWebRequest, getPricing, listWebRequests, listingPhoto, publicListings, setListing, updatePricing, updateWebRequest } from '@/services/website.service';
import { changePortalPassword, disablePortalAccess, normalizeLoginPhone, portalLogin, portalOverview, setPortalAccess, validatePortalSession } from '@/services/portal.service';
import { DEFAULT_PRICING } from '@/domain/shipping-rates';

let admin: Actor;
let sales: Actor;
let accountant: Actor;
let customerId = '';
let otherCustomerId = '';
let stockOrderId = '';
let visiblePhotoId = '';
let hiddenPhotoId = '';

describe('public website and customer portal (T31)', () => {
  beforeAll(async () => {
    await freshDatabase();
    admin = await makeUser('ADMIN');
    sales = await makeUser('SALES');
    accountant = await makeUser('ACCOUNTANT');
    await setRate(admin, { effectiveDate: '2026-01-01', rate: '7' });
    customerId = (await createCustomer(admin, { name: 'أحمد محمد', phone1: '0912345678' })).customer.id;
    otherCustomerId = (await createCustomer(admin, { name: 'زبون ثاني', phone1: '0923456789' })).customer.id;
    const c = await makeContainer(admin, 'MSKU1234567', '1800', { eta: '2026-12-28' });
    const mine = await goldenOrder(admin, { containerId: c.id, customerId });
    const usdBox = (await prisma.cashAccount.findFirstOrThrow({ where: { currency: 'USD' } })).id;
    await createPayment(admin, { customerId, orderId: mine.id, businessDate: '2026-11-02', amount: '5000', currency: 'USD', cashAccountId: usdBox, exchangeRate: '7' });
    await goldenOrder(admin, { customerId: otherCustomerId, lot: '22222222', vin: vin() });
    const stock = await goldenOrder(admin, { containerId: c.id, customerId: otherCustomerId, lot: '33333333', vin: vin() });
    stockOrderId = stock.id;
    const img = await sharp({ create: { width: 640, height: 480, channels: 3, background: { r: 30, g: 60, b: 200 } } }).jpeg().toBuffer();
    visiblePhotoId = (await uploadPhoto(admin, { ownerType: 'ORDER', ownerId: stockOrderId, stage: 'AUCTION', buffer: img, visibleToCustomer: true })).id;
    hiddenPhotoId = (await uploadPhoto(admin, { ownerType: 'ORDER', ownerId: stockOrderId, stage: 'YARD', buffer: img, visibleToCustomer: false })).id;
  });

  it('calculator price list: seeded from the owner list, editable only with WEBSITE:edit, validated and audited', async () => {
    const p = await getPricing();
    expect(p.yards).toHaveLength(DEFAULT_PRICING.yards.length);
    expect(p.serviceFeeUsd).toBe('100');
    await expect(updatePricing(accountant, p, null)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(updatePricing(admin, { ...p, transferFactor: '2' }, null)).rejects.toMatchObject({ code: 'VALIDATION' });
    const r = await updatePricing(admin, { ...p, serviceFeeUsd: '120' }, null);
    expect((await getPricing()).serviceFeeUsd).toBe('120');
    await expect(updatePricing(admin, { ...p, serviceFeeUsd: '130' }, r.version + 5)).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
    expect(await prisma.auditLog.count({ where: { module: 'WEBSITE', entityId: 'website.pricing' } })).toBe(1);
  });

  it('market: only listed, unsold cars; whitelisted fields; only customer-visible photos', async () => {
    expect(await publicListings()).toHaveLength(0);
    const o = await prisma.order.findUniqueOrThrow({ where: { id: stockOrderId } });
    await expect(setListing(admin, stockOrderId, { listed: true, priceUsd: null, note: null, verdict: null, expertNote: null, version: o.version })).rejects.toMatchObject({ code: 'VALIDATION' });
    await setListing(sales, stockOrderId, { listed: true, priceUsd: '12500', note: 'نظيفة', verdict: 'GOOD', expertNote: 'مطلوبة وصيانتها سهلة', version: o.version });
    const list = await publicListings();
    expect(list).toHaveLength(1);
    const l = list[0]!;
    expect(l).toMatchObject({ id: stockOrderId, priceUsd: '12500', verdict: 'GOOD', year: 2020, model: 'Accord', eta: '2026-12-28', group: 'ON_THE_WAY' });
    expect(l.photoIds).toEqual([visiblePhotoId]);
    const keys = Object.keys(l).sort();
    expect(keys).toEqual(['auction', 'damage', 'daysRemaining', 'eta', 'expertNote', 'group', 'id', 'make', 'model', 'note', 'photoIds', 'priceUsd', 'stageAr', 'verdict', 'year']);
    expect(JSON.stringify(l)).not.toMatch(/vin|lot|cost|profit|1HGCV|33333333/i);
    expect((await listingPhoto(stockOrderId, visiblePhotoId)).id).toBe(visiblePhotoId);
    await expect(listingPhoto(stockOrderId, hiddenPhotoId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('a confirmed sale removes the car from the market automatically', async () => {
    const o = await prisma.order.findUniqueOrThrow({ where: { id: stockOrderId } });
    await confirmSale(admin, stockOrderId, { businessDate: '2026-11-20', version: o.version });
    expect(await publicListings()).toHaveLength(0);
    await expect(listingPhoto(stockOrderId, visiblePhotoId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('website requests: numbered, validated, rate limited, honeypot, staff workflow', async () => {
    const r = await createWebRequest({ kind: 'FIND_CAR', name: 'سالم', phone: '0911111111', payload: { budget: '40000', currency: 'LYD' } }, '10.0.0.1');
    expect(r.requestNo).toMatch(/^WR-\d{4}-00001$/);
    await expect(createWebRequest({ kind: 'CONTACT', name: 'س', phone: '0911111111', payload: {} }, '10.0.0.2')).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(createWebRequest({ kind: 'CONTACT', name: 'سالم', phone: '12', payload: {} }, '10.0.0.2')).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(createWebRequest({ kind: 'CONTACT', name: 'bot', phone: '0911111111', payload: {}, honeypot: 'http://spam' }, '10.0.0.3')).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(createWebRequest({ kind: 'LISTING', name: 'سالم', phone: '0911111111', payload: {}, orderId: stockOrderId }, '10.0.0.4')).rejects.toMatchObject({ code: 'VALIDATION' }); // sold → no longer listed
    for (let i = 0; i < 8; i++) await createWebRequest({ kind: 'CONTACT', name: 'زائر', phone: `09200000${10 + i}`, payload: {} }, '10.0.0.9');
    await expect(createWebRequest({ kind: 'CONTACT', name: 'زائر', phone: '0920000099', payload: {} }, '10.0.0.9')).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    // staff see it, with a notification
    const list = await listWebRequests(sales, { status: 'NEW', kind: 'FIND_CAR' });
    expect(list.rows).toHaveLength(1);
    expect(list.rows[0]!.whatsapp).toBe('218911111111');
    expect(await prisma.notification.count({ where: { type: 'WEB_REQUEST', userId: sales.userId } })).toBeGreaterThan(0);
    await expect(listWebRequests(accountant, {})).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const row = list.rows[0]!;
    await updateWebRequest(sales, row.id, { status: 'CONTACTED', staffNote: 'بعثناله 3 خيارات', version: row.version });
    await expect(updateWebRequest(sales, row.id, { status: 'CLOSED', staffNote: null, version: row.version })).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
  });

  it('portal: office issues a password; login by phone; lockout; sees only own data', async () => {
    expect(normalizeLoginPhone('+218 91-234-5678')).toBe('0912345678');
    expect(normalizeLoginPhone('912345678')).toBe('0912345678');
    await expect(setPortalAccess(accountant, customerId, { phone: '0912345678' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const issued = await setPortalAccess(sales, customerId, { phone: '0912345678' });
    expect(issued.password).toMatch(/^\d{8}$/);
    await expect(setPortalAccess(admin, otherCustomerId, { phone: '0912345678' })).rejects.toMatchObject({ code: 'VALIDATION' }); // phone taken

    await expect(portalLogin({ phone: '0912345678', password: 'wrong-pass', ip: '1.1.1.1', userAgent: null })).rejects.toMatchObject({ code: 'INVALID_LOGIN' });
    await expect(portalLogin({ phone: '0999999999', password: issued.password, ip: '1.1.1.1', userAgent: null })).rejects.toMatchObject({ code: 'INVALID_LOGIN' });
    const { token } = await portalLogin({ phone: '218912345678', password: issued.password, ip: '1.1.1.1', userAgent: 'vitest' });
    const s = (await validatePortalSession(token))!;
    expect(s.customerId).toBe(customerId);

    const ov = await portalOverview(s);
    expect(ov.customer.name).toBe('أحمد محمد');
    expect(ov.cars).toHaveLength(1);
    expect(ov.cars[0]).toMatchObject({ money: { currency: 'USD', paid: '5000.00' } });
    const json = JSON.stringify(ov);
    expect(json).not.toMatch(/زبون ثاني|22222222|vTotalCost|xProfit|kBid|supplier|internalNotes/);
    expect(ov.statement.rows.length).toBeGreaterThan(0);

    // a staff session token is not a portal token and vice versa
    expect(await validatePortalSession('x'.repeat(43))).toBeNull();

    // password change revokes other sessions but keeps the current one
    const second = await portalLogin({ phone: '0912345678', password: issued.password, ip: '1.1.1.1', userAgent: null });
    await expect(changePortalPassword(s, 'nope', 'newpass123')).rejects.toMatchObject({ code: 'VALIDATION' });
    await changePortalPassword(s, issued.password, 'newpass123');
    expect(await validatePortalSession(token)).not.toBeNull();
    expect(await validatePortalSession(second.token)).toBeNull();

    // lockout after 5 wrong passwords
    for (let i = 0; i < 4; i++) await expect(portalLogin({ phone: '0912345678', password: 'bad', ip: '2.2.2.2', userAgent: null })).rejects.toMatchObject({ code: 'INVALID_LOGIN' });
    await expect(portalLogin({ phone: '0912345678', password: 'bad', ip: '2.2.2.2', userAgent: null })).rejects.toMatchObject({ code: 'LOCKED' });
    await expect(portalLogin({ phone: '0912345678', password: 'newpass123', ip: '2.2.2.2', userAgent: null })).rejects.toMatchObject({ code: 'LOCKED' });

    // reset by office unlocks; disabling ends every session
    const again = await setPortalAccess(admin, customerId, { phone: '0912345678', password: 'office-set-1' });
    const third = await portalLogin({ phone: '0912345678', password: again.password, ip: '3.3.3.3', userAgent: null });
    await disablePortalAccess(admin, customerId);
    expect(await validatePortalSession(third.token)).toBeNull();
    await expect(portalLogin({ phone: '0912345678', password: again.password, ip: '3.3.3.3', userAgent: null })).rejects.toMatchObject({ code: 'INVALID_LOGIN' });
    expect(await prisma.auditLog.count({ where: { module: 'WEBSITE', entityType: 'Customer', entityId: customerId } })).toBe(3);
  });
});
