/**
 * §20.8 main flow, driven through the real UI on a clean install:
 * setup wizard → container → 3 cars → sell one with a discount and LYD + USD payments → customer fine →
 * statuses through to delivered → invoice PDF → public tracking link → delete a wrong payment → restore it →
 * live balance sheet. Plus §20.6 (concurrent edit → conflict) and §20.9 (clean start = zero KPIs).
 */
import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import { PASSWORD, choose, containerNo, dialog, field, fill, login, search, today } from './helpers';

test.describe.configure({ mode: 'serial' });

let ctx: BrowserContext;
let page: Page;
let orderId = '';
let orderNo = '';
const CONTAINER = containerNo('MSKU765432');
const VINS = ['JHMCV1F30LA700001', 'JHMCV1F30LA700002', 'JHMCV1F30LA700003'];

type OrderJson = { acRemaining: string; abPaid: string; version: number; status: { nameAr: string }; saleStatus: string };
/** GET an API route with the logged-in session; unwraps the { data } envelope. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function getJson<T = any>(p: Page, path: string): Promise<T> {
  const r = await p.request.get(path);
  expect(r.ok(), `${path} → ${r.status()}`).toBe(true);
  return (await r.json()).data as T;
}
const getOrder = () => getJson<OrderJson>(page, `/api/orders/${orderId}`);
const remaining = async () => Number((await getOrder()).acRemaining);
const booksBalanced = async () => {
  const tb = await getJson(page, '/api/accounting/trial');
  expect(tb.balanced, `trial balance ${tb.totalDebit} / ${tb.totalCredit}`).toBe(true);
};

test.beforeAll(async ({ browser }) => {
  ctx = await browser.newContext();
  page = await ctx.newPage();
  // surface API errors in the test log (helps diagnose UI failures)
  page.on('response', async (r) => {
    if (r.url().includes('/api/') && r.status() >= 400 && r.request().method() !== 'GET') console.warn(`[api ${r.status()}] ${r.request().method()} ${r.url()} ${(await r.text().catch(() => '')).slice(0, 300)}`);
  });
});
test.afterAll(async () => ctx.close());

test('clean install: setup wizard creates the Super Admin; every KPI is zero', async () => {
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/setup/);
  await fill(page, 'الاسم الكامل', 'مدير الاختبار');
  await fill(page, 'اسم المستخدم', 'admin');
  await fill(page, 'كلمة المرور', PASSWORD);
  await fill(page, 'تأكيد كلمة المرور', PASSWORD);
  await page.getByRole('button', { name: 'إنشاء الحساب والبدء' }).click();
  await expect(page).toHaveURL(/dashboard/);
  const d = await getJson(page, '/api/dashboard');
  expect(d.kpis.carCount).toBe(0);
  for (const [k, v] of Object.entries(d.kpis)) if (v && typeof v === 'object') expect(Number((v as { usd: string }).usd), k).toBe(0);
});

test('create a customer and a container', async () => {
  await page.goto('/customers');
  await page.getByRole('button', { name: '+ عميل جديد' }).click();
  const c = dialog(page, 'عميل جديد');
  await fill(c, 'الاسم', 'سالم الورفلي');
  await fill(c, 'الهاتف', '0912345678');
  await c.getByRole('button', { name: 'حفظ' }).click();
  await expect(page).toHaveURL(/\/customers\/[0-9a-f-]+/);

  await page.goto('/containers');
  await page.getByRole('button', { name: '+ حاوية جديدة' }).click();
  const d = dialog(page, 'حاوية جديدة');
  await fill(d, 'رقم الحاوية', CONTAINER);
  await choose(d, 'خط الملاحة', 'Maersk');
  await choose(d, 'حالة الشحنة', 'محجوزة');
  await fill(d, 'تكلفة الشحن الكلية', '5400');
  await d.getByRole('button', { name: 'حفظ' }).click();
  await expect(page).toHaveURL(/\/containers\/[0-9a-f-]+/);
  await expect(page.getByText(CONTAINER).first()).toBeVisible();
});

test('add 3 cars to the container (first one sold to the customer)', async () => {
  for (const [i, vin] of VINS.entries()) {
    await page.goto('/orders/new');
    await choose(page, 'المزاد', 'Copart');
    await fill(page, 'رقم اللوت', String(71000001 + i));
    await fill(page, 'رقم الشاصي VIN', vin);
    await fill(page, 'السنة', '2020');
    await choose(page, 'الماركة', 'Honda');
    const model = field(page, 'الموديل');
    if (await model.locator('select').count()) await choose(page, 'الموديل', /Accord|أكورد/);
    else await model.locator('input').fill('Accord');
    await search(page, 'الحاوية', CONTAINER.slice(0, 8), CONTAINER);
    if (i === 0) {
      await search(page, 'العميل', 'سالم', 'سالم الورفلي');
      await choose(page, 'عملة الصفقة', /دولار/);
      await fill(page, 'سعر البيع', '11500');
    }
    await fill(page, 'K سعر المزايدة', '4200');
    await fill(page, 'L رسوم المزاد', '1050');
    await fill(page, 'M سحب داخلي أمريكا', '350');
    await page.getByRole('button', { name: 'حفظ', exact: true }).click();
    await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/);
    if (i === 0) {
      orderId = page.url().split('/').pop()!;
      orderNo = (await page.locator('h1').first().textContent())!.split(' ')[0]!;
    }
  }
  const c = await getJson(page, `/api/containers?q=${CONTAINER}`);
  const row = (c.rows ?? c).find((x: { containerNo: string }) => x.containerNo === CONTAINER);
  expect(row.carCount).toBe(3);
  // container cost split exactly: 5400 / 3 = 1800 per car
  const o = await getOrder();
  expect(Number((o as unknown as { pOceanShare: string }).pOceanShare)).toBe(1800);
  await booksBalanced();
});

async function addPayment(amount: string, currency: 'دولار $' | 'دينار د.ل') {
  await page.goto(`/orders/${orderId}`);
  await page.getByRole('button', { name: '+ دفعة' }).click();
  const d = dialog(page, `دفعة على ${orderNo}`);
  await fill(d, 'المبلغ', amount);
  await field(d, 'المبلغ').locator('select').first().selectOption({ label: currency });
  await choose(d, 'الخزينة / المصرف', currency.startsWith('دولار') ? /دولار/ : /دينار/);
  await d.getByRole('button', { name: 'حفظ وإصدار الإيصال' }).click();
  await expect(d).toBeHidden();
}

test('deposit, sale, discount, LYD payment: exact remaining balance', async () => {
  await addPayment('5000', 'دولار $');
  expect(await remaining()).toBe(6500);

  await page.goto(`/orders/${orderId}`);
  await page.getByRole('button', { name: 'تأكيد البيع' }).click();
  await dialog(page, 'تأكيد البيع').getByRole('button', { name: 'تأكيد' }).click();
  await expect.poll(async () => (await getOrder()).saleStatus).toBe('CONFIRMED');

  await page.getByRole('button', { name: '+ خصم' }).click();
  const d = dialog(page, 'طلب خصم');
  await fill(d, 'القيمة', '500');
  await fill(d, 'السبب', 'خصم عميل دائم');
  await d.getByRole('button', { name: 'حفظ' }).click();
  await expect(d).toBeHidden();
  expect(await remaining()).toBe(6000);

  await addPayment('6500', 'دينار د.ل'); // 6500 LYD at 6.5 = 1000 USD
  expect(await remaining()).toBe(5000);
  await booksBalanced();
});

test('customer fine adds to what the customer owes', async () => {
  await page.goto(`/orders/${orderId}`);
  await page.getByRole('button', { name: '+ غرامة' }).click();
  const d = dialog(page, 'غرامة جديدة');
  await choose(d, 'نوع الغرامة', /أرضيات/);
  await choose(d, 'تُحمّل على', /العميل/);
  await fill(d, 'المبلغ', '150');
  await d.getByRole('button', { name: 'حفظ' }).click();
  await expect(d).toBeHidden();
  expect(await remaining()).toBe(5150);
  await booksBalanced();
});

test('delete a wrong payment, then restore it from the recycle bin', async () => {
  await addPayment('999', 'دولار $');
  expect(await remaining()).toBe(4151);

  await page.goto(`/orders/${orderId}`);
  const row = page.locator('tr', { hasText: '999.00' }).first();
  await row.getByRole('button', { name: 'حذف' }).click();
  const c = dialog(page, /حذف الدفعة/);
  await fill(c, 'السبب', 'دفعة مسجلة بالخطأ');
  await c.getByRole('button', { name: 'نقل إلى سلة المحذوفات' }).click();
  await expect(c).toBeHidden();
  expect(await remaining()).toBe(5150);
  await booksBalanced();

  await page.goto('/recycle-bin');
  const binRow = page.locator('tr', { hasText: 'دفعة مسجلة بالخطأ' }).first();
  await binRow.getByRole('button', { name: 'استرجاع' }).click();
  await expect.poll(remaining).toBe(4151);
  await booksBalanced();

  // it really was wrong: delete it again (stays in the bin)
  await page.goto(`/orders/${orderId}`);
  await page.locator('tr', { hasText: '999.00' }).first().getByRole('button', { name: 'حذف' }).click();
  const c2 = dialog(page, /حذف الدفعة/);
  await fill(c2, 'السبب', 'دفعة مكررة');
  await c2.getByRole('button', { name: 'نقل إلى سلة المحذوفات' }).click();
  await expect.poll(remaining).toBe(5150);
});

test('settle and move the car through every stage to delivered', async () => {
  await addPayment('5150', 'دولار $');
  expect(await remaining()).toBe(0);
  for (const status of ['تم الدفع للمزاد', 'تم التحميل في الحاوية', 'في الطريق إلى ليبيا', 'وصلت الميناء', 'جاهزة للتسليم', 'تم الاستلام']) {
    await page.goto(`/orders/${orderId}`);
    await page.getByRole('button', { name: 'تغيير الحالة' }).first().click();
    const d = dialog(page);
    await choose(d, 'الحالة الجديدة', status);
    await d.getByRole('button', { name: 'حفظ' }).click();
    await expect(d).toBeHidden();
    await expect.poll(async () => (await getOrder()).status.nameAr).toBe(status);
  }
  await booksBalanced();
});

test('print the sale invoice (Arabic PDF)', async () => {
  const r = await page.request.get(`/api/documents/order/${orderId}?kind=INVOICE`);
  expect(r.status()).toBe(200);
  expect(r.headers()['content-type']).toContain('application/pdf');
  expect((await r.body()).subarray(0, 4).toString()).toBe('%PDF');
  const again = await page.request.get(`/api/documents/order/${orderId}?kind=INVOICE`);
  expect(again.status()).toBe(200); // reprint is allowed (marked «نسخة», same number)
});

test('open the public tracking link: status visible, no cost or profit', async ({ browser }) => {
  await page.goto(`/orders/${orderId}`);
  await page.getByRole('button', { name: 'رابط التتبع' }).click();
  const url = (await dialog(page).locator('p[dir=ltr]').first().textContent())!.trim();
  expect(url).toMatch(/\/track\/[A-Za-z0-9_-]{20,}$/);

  const anon = await browser.newContext();
  const p = await anon.newPage();
  const res = await p.goto(new URL(url).pathname);
  expect(res!.status()).toBe(200);
  await expect(p.getByText('تم الاستلام').first()).toBeVisible();
  await expect(p.getByText(VINS[0]!).first()).toBeVisible();
  const html = await p.content();
  for (const secret of ['4,200', '4200', '1,050', 'تكلفة', 'ربح', 'كلفة']) expect(html, `leaked «${secret}»`).not.toContain(secret);
  expect((await p.goto('/track/this-token-does-not-exist-000000'))!.status()).toBe(404);
  await anon.close();
});

test('public website: calculator → request reaches the staff; customer portal shows only their own cars (T31)', async ({ browser }) => {
  const anon = await browser.newContext();
  const p = await anon.newPage();
  await p.goto('/');
  await expect(p.getByRole('heading', { name: /سيارتك من مزادات أمريكا/ })).toBeVisible();
  await p.goto('/calculator');
  await expect(p.getByText('$9,590.08')).toBeVisible(); // Copart $6,500 live · Atlanta East · 4 per container (owner list 22/10/2026)
  await p.locator('#rf-name-CALCULATOR').fill('زائر الاختبار');
  await p.locator('#rf-phone-CALCULATOR').fill('0920000001');
  await p.getByRole('button', { name: 'ابعت الطلب' }).click();
  await expect(p.getByText(/وصلنا طلبك رقم/)).toBeVisible();

  await page.goto('/website/requests');
  await expect(page.getByText('زائر الاختبار')).toBeVisible();

  // the office gives the customer a website login from the customer page
  await page.goto('/customers');
  await page.getByText('سالم الورفلي').first().click();
  await expect(page).toHaveURL(/\/customers\/[0-9a-f-]+/);
  await page.getByRole('button', { name: 'إنشاء حساب' }).click();
  const pw = (await page.getByText(/كلمة السر الجديدة/).locator('span.num').textContent())!.trim();
  expect(pw).toMatch(/^\d{8}$/);

  await p.goto('/portal');
  await expect(p).toHaveURL(/portal\/login/);
  await p.locator('#p-phone').fill('0912345678');
  await p.locator('#p-pass').fill(pw);
  await p.getByRole('button', { name: 'دخول' }).click();
  await expect(p.getByRole('heading', { name: /أهلاً سالم الورفلي/ })).toBeVisible();
  const html = await p.content();
  expect(html).toContain(orderNo);
  // no other customer's cars, no purchase cost or profit (the site menu itself says «حاسبة التكلفة», so check figures)
  for (const secret of [VINS[1]!, VINS[2]!, '4,200', '4200', 'ربح']) expect(html, `leaked «${secret}»`).not.toContain(secret);
  await anon.close();
});

test('live balance sheet reflects the activity and the books balance', async () => {
  await page.goto('/balance-sheet');
  await expect(page.getByRole('heading', { name: 'الوضع المالي الحي' })).toBeVisible();
  const live = await getJson(page, '/api/balance-sheet');
  expect(Number(live.cashTotalUsd)).toBeCloseTo(5000 + 1000 + 5150, 2);
  expect(Number(live.receivables)).toBe(0);
  expect(Number(live.totalAssets) - Number(live.totalLiabilities)).toBeCloseTo(Number(live.netPosition), 2);
  await booksBalanced();
});

test('concurrent edit: the second editor gets a conflict, no silent overwrite (§20.6)', async ({ browser }) => {
  const other = await browser.newContext();
  const p2 = await other.newPage();
  await login(p2);
  await page.goto(`/orders/${orderId}`);
  await p2.goto(`/orders/${orderId}`);
  await page.getByRole('button', { name: 'تعديل البيانات' }).click();
  await p2.getByRole('button', { name: 'تعديل البيانات' }).click();
  await fill(dialog(page), 'الساحة / الولاية', 'Houston TX');
  await dialog(page).getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(dialog(page)).toBeHidden();
  await fill(dialog(p2), 'الساحة / الولاية', 'Dallas TX');
  await dialog(p2).getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(p2.getByRole('heading', { name: 'تعارض في التعديل' })).toBeVisible();
  const o = (await getOrder()) as unknown as { yardLocation: string };
  expect(o.yardLocation).toBe('Houston TX');
  await other.close();
  expect(today()).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
});
