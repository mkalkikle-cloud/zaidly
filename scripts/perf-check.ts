/**
 * Performance check (§19): list pages must answer in < 1 s with 10,000+ cars.
 * Usage: DATABASE_URL=… npx tsx scripts/perf-check.ts   (run against a copy of production data or a bulk-loaded DB)
 */
import { existsSync } from 'node:fs';
if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
import { prisma } from '../src/lib/db';
import { loadActor } from '../src/services/actor';
import { listOrders, tabCounts } from '../src/services/orders-query.service';
import { listCustomers } from '../src/services/customers.service';
import { dashboard } from '../src/services/reports.service';
import { trialBalance } from '../src/services/accounting/engine';

async function time(label: string, fn: () => Promise<unknown>, runs = 5) {
  await fn(); // warm-up
  const t: number[] = [];
  for (let i = 0; i < runs; i++) { const s = performance.now(); await fn(); t.push(performance.now() - s); }
  t.sort((a, b) => a - b);
  const p50 = t[Math.floor(runs / 2)]!;
  const max = t[runs - 1]!;
  console.info(`${max < 1000 ? '✓' : '✗'} ${label.padEnd(44)} median ${p50.toFixed(0).padStart(5)} ms   max ${max.toFixed(0).padStart(5)} ms`);
  return max;
}

const admin = await prisma.user.findFirstOrThrow({ where: { isSuperAdmin: true } });
const actor = await loadActor(admin.id);
const n = await prisma.order.count({ where: { deletedAt: null } });
const someCustomer = await prisma.order.findFirstOrThrow({ where: { customerId: { not: null } }, select: { customerId: true, vin: true } });
console.info(`Cars: ${n}, customers: ${await prisma.customer.count()}`);
const worst = Math.max(
  await time('orders list, all, page 1 (50 rows)', () => listOrders(actor, { tab: 'ALL', page: 1, pageSize: 50 })),
  await time('orders list, tab IN_TRANSIT, sorted by ETA', () => listOrders(actor, { tab: 'IN_TRANSIT', page: 1, pageSize: 50, sort: 'purchaseDate', dir: 'desc' })),
  await time('orders list, last page', () => listOrders(actor, { tab: 'ALL', page: Math.ceil(n / 50), pageSize: 50 })),
  await time('tab counts (all categories)', () => tabCounts(actor, {})),
  await time('search VIN last 6', () => listOrders(actor, { q: someCustomer.vin.slice(-6), page: 1, pageSize: 50 })),
  await time('search order number', () => listOrders(actor, { q: 'ZL-2026-0010', page: 1, pageSize: 50 })),
  await time('filter by customer + balance due', () => listOrders(actor, { customerId: someCustomer.customerId!, hasBalance: true, page: 1, pageSize: 50 })),
  await time('customers list page 1', () => listCustomers(actor, { page: 1, pageSize: 50 })),
  await time('customers search by name', () => listCustomers(actor, { q: 'عميل اختبار 25', page: 1, pageSize: 50 })),
  await time('dashboard KPIs (all periods)', () => dashboard(actor, {}), 3),
  await time('trial balance', () => trialBalance(prisma), 3),
);
await prisma.$disconnect();
console.info(worst < 1000 ? 'PASS: every measured page < 1 s' : 'FAIL: at least one page ≥ 1 s');
process.exit(worst < 1000 ? 0 : 1);
