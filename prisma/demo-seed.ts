/**
 * DEMO seed — realistic sample business data for training and demos.
 *
 * Refuses to run unless DEMO_MODE=true, and refuses to run on a database that already
 * contains business data. Everything is created through the service layer, so every
 * figure, journal entry and audit record is produced exactly as in real use.
 *
 *   DEMO_MODE=true npm run db:demo            # ~45 cars
 *   DEMO_MODE=true npm run db:demo -- --cars=200
 */
import { existsSync } from 'node:fs';
if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');

import { prisma } from '../src/lib/db';
import { seedBase } from '../src/services/seed.service';
import { setupSuperAdmin } from '../src/services/auth.service';
import { loadActor, type Actor } from '../src/services/actor';
import { createUser } from '../src/services/users.service';
import { createCustomer } from '../src/services/customers.service';
import { createContainer } from '../src/services/containers.service';
import { createOrder, addCost, confirmSale } from '../src/services/orders.service';
import { changeStatus, changeContainerStatus } from '../src/services/status.service';
import { createPayment } from '../src/services/payments.service';
import { requestDiscount, decideDiscount } from '../src/services/discounts.service';
import { createFine } from '../src/services/fines.service';
import { createExpense } from '../src/services/expenses.service';
import { saveSupplierPayment, supplierBalance, upsertSupplier } from '../src/services/suppliers.service';
import { saveTransfer } from '../src/services/treasury.service';
import { trialBalance } from '../src/services/accounting/engine';
import { todayTripoli, type IsoDate } from '../src/domain/dates';
import { checkContainerNo } from '../src/domain/order-calc';

const DEMO_PASSWORD = 'Forza2026Secure';

// deterministic PRNG so every demo database looks the same
let seed = 20261113;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = <T,>(a: T[]): T => a[Math.floor(rnd() * a.length)]!;
const between = (lo: number, hi: number, step = 50) => Math.round((lo + rnd() * (hi - lo)) / step) * step;

const VIN_CHARS = 'ABCDEFGHJKLMNPRSTUVWXYZ0123456789';
let vinN = 0;
function demoVin(): string {
  vinN++;
  // starts with J/K/W (non-North-American WMI → no check-digit enforcement), unique by counter
  let s = pick(['JHM', 'KMH', 'WBA', 'JTD', 'WDD']);
  while (s.length < 11) s += VIN_CHARS[Math.floor(rnd() * VIN_CHARS.length)];
  return s + String(vinN).padStart(6, '0');
}

function addDays(d: IsoDate, n: number): IsoDate {
  return new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10) as IsoDate;
}
const at = (d: IsoDate, h = 10) => `${d}T${String(h).padStart(2, '0')}:00:00+02:00`;

const CUSTOMERS = [
  ['محمد علي الورفلي', '0912345601', 'طرابلس'], ['أحمد سالم القماطي', '0923456702', 'طرابلس'], ['عبدالله خليفة المصراتي', '0914567803', 'مصراتة'],
  ['خالد عمر الزوي', '0925678904', 'بنغازي'], ['سالم محمد الترهوني', '0916789005', 'ترهونة'], ['يوسف إبراهيم الككلي', '0927890106', 'طرابلس'],
  ['علي حسين الشريف', '0918901207', 'الزاوية'], ['مصطفى أحمد بن غلبون', '0929012308', 'بنغازي'], ['إبراهيم مفتاح العبيدي', '0910123409', 'البيضاء'],
  ['عمر الطاهر الزنتاني', '0921234510', 'الزنتان'], ['فتحي رمضان السويحلي', '0912345611', 'مصراتة'], ['نوري عبدالسلام الجهاني', '0923456712', 'سبها'],
  ['شركة الأمل لتجارة السيارات', '0914567813', 'طرابلس'], ['معرض النجمة للسيارات', '0925678914', 'بنغازي'], ['هشام بشير القرقني', '0916789015', 'صبراتة'],
] as const;

const CARS: Array<[string, string, number, number]> = [
  // make, model, sale-price low, sale-price high (USD)
  ['Toyota', 'Camry', 9000, 16000], ['Toyota', 'Corolla', 7000, 12000], ['Hyundai', 'Elantra', 6500, 11000], ['Hyundai', 'Sonata', 8000, 14000],
  ['Kia', 'Optima', 7500, 13000], ['Kia', 'Sportage', 10000, 18000], ['Honda', 'Accord', 9000, 15000], ['Honda', 'Civic', 7500, 12500],
  ['Nissan', 'Altima', 7000, 12000], ['Ford', 'Fusion', 6500, 10500], ['Chevrolet', 'Malibu', 6500, 10500], ['Mercedes-Benz', 'C-Class', 14000, 24000],
];

async function main() {
  if (process.env.DEMO_MODE !== 'true') {
    console.error('Refusing to run: set DEMO_MODE=true. Demo data must never be loaded into a production database.');
    process.exit(1);
  }
  const carsArg = process.argv.find((a) => a.startsWith('--cars='));
  const totalCars = Math.max(6, Number(carsArg?.split('=')[1] ?? 45));

  await seedBase(prisma);
  if ((await prisma.order.count()) > 0 || (await prisma.user.count()) > 0) {
    console.error('Refusing to run: the database already contains users or business data.');
    process.exit(1);
  }

  const owner = await setupSuperAdmin({ username: 'admin', fullName: 'مدير النظام (تجريبي)', password: DEMO_PASSWORD });
  const admin: Actor = await loadActor(owner.id);
  const roles = await prisma.role.findMany();
  const roleId = (code: string) => roles.find((r) => r.code === code)!.id;
  for (const [username, fullName, code] of [['accountant', 'المحاسب (تجريبي)', 'ACCOUNTANT'], ['sales', 'موظف المبيعات (تجريبي)', 'SALES'], ['ops', 'موظف الشحن (تجريبي)', 'LOGISTICS']] as const) {
    if (roles.some((r) => r.code === code)) await createUser(admin, { username, fullName, password: DEMO_PASSWORD, roleId: roleId(code) });
  }

  const list = async (listType: string) => prisma.lookupItem.findMany({ where: { listType, deletedAt: null }, orderBy: { sortOrder: 'asc' } });
  const auctions = await list('AUCTION');
  const makes = await list('MAKE');
  const damages = await list('DAMAGE_TYPE');
  const ports = await list('PORT_ARRIVAL');
  const expenseCat = async (labelAr: string) => (await list('EXPENSE_CATEGORY')).find((c) => c.labelAr === labelAr)!.id;
  const fineTypes = await list('FINE_TYPE');
  const containerStatuses = await list('CONTAINER_STATUS');
  const makeId = (name: string) => makes.find((m) => m.labelAr === name || m.code === name)?.id ?? makes[0]!.id;
  const cStatus = (code: string) => containerStatuses.find((s) => s.code === code)!.id;
  const statuses = await prisma.carStatus.findMany();
  const st = (key: string) => statuses.find((s) => s.systemKey === key)!.id;
  const suppliers = await prisma.supplier.findMany();
  const shippingLine = suppliers.find((s) => s.supplierType === 'SHIPPING_LINE')!;
  // demo clearance agent (suppliers are master data the owner maintains; the base seed ships only auctions and lines)
  const clearance = suppliers.find((s) => s.supplierType === 'CLEARANCE_AGENT')
    ?? (await upsertSupplier(admin, { supplierType: 'CLEARANCE_AGENT', name: 'مكتب التخليص الجمركي - ميناء طرابلس', phone: '0913000000', defaultCurrency: 'USD' }));
  const usdBox = (await prisma.cashAccount.findFirstOrThrow({ where: { currency: 'USD' } })).id;
  const lydBox = (await prisma.cashAccount.findFirstOrThrow({ where: { currency: 'LYD' } })).id;

  const today = todayTripoli();
  const start = addDays(today, -120);

  // opening capital: owner funds the USD and LYD boxes
  const { postOpeningBalances } = await import('../src/services/accounting/accounting.service');
  await postOpeningBalances(admin, { businessDate: addDays(start, -1), capitalUsd: undefined, cash: [{ cashAccountId: usdBox, amount: '400000', rate: '6.5' }, { cashAccountId: lydBox, amount: '650000', rate: '6.5' }], customers: [], suppliers: [] });

  const customers = [];
  for (const [name, phone, city] of CUSTOMERS) customers.push((await createCustomer(admin, { name, phone1: phone, cityText: city })).customer);

  // containers: each with 4 cars, staged from "booked" (newest) to "unloaded" (oldest)
  const perContainer = 4;
  const nContainers = Math.max(1, Math.floor((totalCars * 0.75) / perContainer));
  const stages = ['UNLOADED', 'UNLOADED', 'ARRIVED', 'AT_SEA', 'AT_SEA', 'LOADED', 'BOOKED'];
  let carNo = 0;
  const sold: Array<{ id: string; date: IsoDate; customerId: string; price: number; currency: 'USD' | 'LYD' }> = [];

  // ISO 6346: pick the check digit that validates without a warning
  const isoCheck = (ownerAndSerial: string) => String([...Array(10).keys()].find((d) => !checkContainerNo(ownerAndSerial + d).warning) ?? 0);

  async function makeCar(purchase: IsoDate, containerId: string | null, customerId: string | null) {
    const [make, model, lo, hi] = pick(CARS);
    const k = between(lo * 0.35, hi * 0.45);
    const currency: 'USD' | 'LYD' = rnd() < 0.3 ? 'LYD' : 'USD';
    const priceUsd = between(lo, hi, 100);
    const price = currency === 'USD' ? priceUsd : Math.round((priceUsd * 6.5) / 500) * 500;
    const r = await createOrder(admin, {
      purchaseDate: purchase, auctionId: pick(auctions).id, lotNo: String(40000000 + Math.floor(rnd() * 59999999)), vin: demoVin(), modelYear: 2016 + Math.floor(rnd() * 8),
      makeId: makeId(make), modelText: model, damageTypeId: pick(damages).id, yardLocation: pick(['Houston TX', 'Dallas TX', 'Atlanta GA', 'Newark NJ', 'Savannah GA']),
      containerId, customerId, portOfArrivalId: ports[0]?.id ?? null, dealCurrency: currency, salePrice: customerId ? String(price) : undefined,
      costs: { k: String(k), l: String(between(450, 1200)), m: String(between(200, 650)) },
    });
    carNo++;
    return { order: r.order, price, currency };
  }

  for (let c = 0; c < nContainers; c++) {
    const stage = stages[Math.min(stages.length - 1, Math.floor((c / nContainers) * stages.length))]!;
    const purchase = addDays(start, Math.floor((c / nContainers) * 95));
    const owner = `${pick(['MSKU', 'MSCU', 'CMAU', 'HLXU'])}${String(100000 + c * 7919).slice(0, 6)}`;
    const containerNo = owner + isoCheck(owner);
    const { container } = await createContainer(admin, {
      containerNo, shippingLineSupplierId: shippingLine.id, statusId: cStatus('BOOKED'), totalShippingCost: String(between(5200, 7600, 100)), currency: 'USD',
      allocationMethod: 'EQUAL', costBusinessDate: addDays(purchase, 10), exchangeRate: '6.5', etd: addDays(purchase, 14), eta: addDays(purchase, 45),
    });
    const cars = [];
    for (let i = 0; i < perContainer; i++) {
      const cust = rnd() < 0.85 ? pick(customers).id : null;
      cars.push({ ...(await makeCar(addDays(purchase, i), container.id, cust)), customerId: cust });
    }
    // everyone gets past the auction-payment stage
    for (const car of cars) await changeStatus(admin, car.order.id, { statusId: st('AUCTION_PAID'), businessAt: at(addDays(purchase, 2)), visibleToCustomer: true });
    const fresh = () => prisma.container.findUniqueOrThrow({ where: { id: container.id } });
    const order = ['LOADED', 'AT_SEA', 'ARRIVED', 'UNLOADED'];
    const upto = order.indexOf(stage);
    for (let s = 0; s <= upto; s++) {
      await changeContainerStatus(admin, container.id, { statusId: cStatus(order[s]!), version: (await fresh()).version, cascade: true, businessAt: at(addDays(purchase, 12 + s * 16)), visibleToCustomer: true });
    }
    // customs, port and local costs once the car has arrived
    for (const car of cars) {
      if (upto >= 2) {
        await addCost(admin, car.order.id, { costType: 'PORT_CLEARANCE', businessDate: addDays(purchase, 46), amount: String(between(300, 600)), currency: 'USD', exchangeRate: '6.5', settlement: 'PAYABLE', supplierId: clearance.id, cashAccountId: null, description: null });
        await addCost(admin, car.order.id, { costType: 'LOCAL_TRANSPORT', businessDate: addDays(purchase, 48), amount: String(between(400, 1200)), currency: 'LYD', exchangeRate: '6.5', settlement: 'CASH', supplierId: null, cashAccountId: lydBox, description: 'نقل من الميناء' });
      }
      if (!car.customerId) continue;
      // deposit before sale; sale + more payments for arrived cars
      const dealUsd = car.currency === 'USD';
      await createPayment(admin, { customerId: car.customerId, orderId: car.order.id, businessDate: addDays(purchase, 3), amount: dealUsd ? String(between(2000, 4000, 500)) : String(between(13000, 26000, 1000)), currency: dealUsd ? 'USD' : 'LYD', cashAccountId: dealUsd ? usdBox : lydBox, exchangeRate: '6.5' });
      if (upto >= 2) {
        const saleDate = addDays(purchase, 50);
        const o = await prisma.order.findUniqueOrThrow({ where: { id: car.order.id } });
        await confirmSale(admin, car.order.id, { businessDate: saleDate, version: o.version });
        sold.push({ id: car.order.id, date: saleDate, customerId: car.customerId, price: car.price, currency: car.currency });
      }
    }
  }

  // a few cars still at the auction / yard, not yet in a container
  while (carNo < totalCars) {
    const purchase = addDays(today, -Math.floor(rnd() * 10));
    const car = await makeCar(purchase, null, rnd() < 0.6 ? pick(customers).id : null);
    if (rnd() < 0.5) await changeStatus(admin, car.order.id, { statusId: st('AUCTION_PAID'), businessAt: at(addDays(purchase, 1)), visibleToCustomer: true });
  }

  // after-sale activity: discounts, more payments (mixed currency), fines, delivery for fully paid cars
  for (const [i, s] of sold.entries()) {
    if (i % 4 === 0) {
      const d = await requestDiscount(admin, { orderId: s.id, kind: 'FIXED', value: s.currency === 'USD' ? '200' : '1300', reason: 'خصم عميل دائم', businessDate: addDays(s.date, 1) });
      if (d.status === 'PENDING') await decideDiscount(admin, d.id, true, null);
    }
    const o = await prisma.order.findUniqueOrThrow({ where: { id: s.id } });
    const remaining = Number(o.acRemaining);
    if (i % 3 !== 2 && remaining > 0) {
      // pay off in the deal currency, sometimes half in the other currency
      if (i % 2 === 0 && o.dealCurrency === 'USD' && remaining > 1000) {
        await createPayment(admin, { customerId: s.customerId, orderId: s.id, businessDate: addDays(s.date, 3), amount: String(Math.round(1000 * 6.5)), currency: 'LYD', cashAccountId: lydBox, exchangeRate: '6.5' });
      }
      const left = Number((await prisma.order.findUniqueOrThrow({ where: { id: s.id } })).acRemaining);
      if (left > 0) await createPayment(admin, { customerId: s.customerId, orderId: s.id, businessDate: addDays(s.date, 5), amount: left.toFixed(2), currency: o.dealCurrency, cashAccountId: o.dealCurrency === 'USD' ? usdBox : lydBox, exchangeRate: '6.5' });
      if (addDays(s.date, 6) <= today) {
        await changeStatus(admin, s.id, { statusId: st('READY'), businessAt: at(addDays(s.date, 5), 11), visibleToCustomer: true });
        await changeStatus(admin, s.id, { statusId: st('DELIVERED'), businessAt: at(addDays(s.date, 6), 12), visibleToCustomer: true, locationText: 'معرض كارز LY - طرابلس' });
      }
    } else if (fineTypes[0]) {
      await createFine(admin, { orderId: s.id, fineTypeId: fineTypes[0].id, businessDate: addDays(s.date, 2), amount: '150', currency: 'USD', exchangeRate: '6.5', chargedTo: i % 2 ? 'CUSTOMER' : 'COMPANY', settlement: 'CASH', cashAccountId: usdBox, note: 'رسوم تأخير استلام من الميناء' });
    }
  }

  // monthly overheads and supplier settlements
  for (let m = 0; m < 4; m++) {
    const d = addDays(start, m * 30 + 25);
    if (d > today) break;
    for (const [cat, desc, amount] of [['إيجار', 'إيجار المعرض', '9000'], ['أخرى', 'كهرباء ومياه', '1200'], ['اتصالات وإنترنت', 'إنترنت واتصالات', '450'], ['تسويق وإعلان', 'إعلانات فيسبوك', '800']] as const) {
      await createExpense(admin, { businessDate: d, categoryId: await expenseCat(cat), description: desc, amount, currency: 'LYD', exchangeRate: '6.5', cashAccountId: lydBox });
    }
    await saveSupplierPayment(admin, { supplierId: shippingLine.id, businessDate: d, amount: '10000', currency: 'USD', exchangeRate: '6.5', cashAccountId: usdBox });
  }
  await saveSupplierPayment(admin, { supplierId: clearance.id, businessDate: addDays(today, -3), amount: '3000', currency: 'USD', exchangeRate: '6.5', cashAccountId: usdBox });
  // settle the auctions: pay each auction house what it is owed, except the last ~10 days of purchases
  const recent = addDays(today, -10);
  for (const auction of suppliers.filter((x) => x.supplierType === 'AUCTION')) {
    const owed = await supplierBalance(prisma, auction.id, recent);
    if (owed.gt(0)) await saveSupplierPayment(admin, { supplierId: auction.id, businessDate: addDays(recent, 1), amount: owed.toFixed(2), currency: 'USD', exchangeRate: '6.5', cashAccountId: usdBox, notes: 'تسوية حساب المزاد' });
  }
  // a currency exchange: buy USD with LYD from the market
  await saveTransfer(admin, { fromCashAccountId: lydBox, toCashAccountId: usdBox, businessDate: addDays(today, -20), fromAmount: '33000', toAmount: '5000', notes: 'شراء دولار من السوق' });

  const tb = await trialBalance(prisma);
  console.info(`Demo data ready: ${await prisma.order.count()} cars, ${await prisma.container.count()} containers, ${customers.length} customers. Trial balance ${tb.balanced ? 'balanced ✓' : 'NOT BALANCED ✗'} (${tb.totalDebit}).`);
  console.info(`Log in with: admin / ${DEMO_PASSWORD}  (also: accountant, sales, ops — same password)`);
  if (!tb.balanced) process.exit(1);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
