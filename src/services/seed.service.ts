import type { Prisma, PrismaClient } from '@prisma/client';
import { newId } from '@/lib/ids';
import { DEFAULT_ROLES, expand } from '@/domain/permissions';
import {
  CAR_STATUSES, CHART_OF_ACCOUNTS, CONTAINER_STATUSES, DEFAULT_SETTINGS, LIST_TYPES, SEED_LISTS, SEED_SUPPLIERS,
} from '@/domain/seed-data';
import { todayTripoli, toDbDate } from '@/domain/dates';

type Db = PrismaClient | Prisma.TransactionClient;

export async function seedBase(db: PrismaClient): Promise<Record<string, number>> {
  return db.$transaction(
    async (tx) => {
      const counts: Record<string, number> = {};
      counts.accounts = await seedAccounts(tx);
      counts.cashAccounts = await seedCashAccounts(tx);
      counts.lists = await seedLists(tx);
      counts.statuses = await seedStatuses(tx);
      counts.suppliers = await seedSuppliers(tx);
      counts.roles = await seedRoles(tx);
      counts.settings = await seedSettings(tx);
      return counts;
    },
    // Hundreds of small round trips: allow a slow link (Vercel builds in the US against a database in Frankfurt, D-47).
    { timeout: 10 * 60_000, maxWait: 60_000 },
  );
}

async function seedAccounts(tx: Db): Promise<number> {
  let n = 0;
  for (const a of CHART_OF_ACCOUNTS) {
    const exists = await tx.account.findUnique({ where: { code: a.code } });
    if (exists) continue;
    const parent = a.parent ? await tx.account.findUniqueOrThrow({ where: { code: a.parent } }) : null;
    await tx.account.create({
      data: {
        id: newId(), code: a.code, nameAr: a.nameAr, type: a.type, parentId: parent?.id ?? null,
        isPostable: a.postable ?? true, subledger: a.subledger ?? 'NONE', isSystem: true, systemKey: a.key ?? null,
        isContra: a.contra ?? false, currency: a.currency ?? null,
      },
    });
    n++;
  }
  return n;
}

async function seedCashAccounts(tx: Db): Promise<number> {
  let n = 0;
  for (const [key, name, currency] of [['BOX_LYD', 'خزينة دينار', 'LYD'], ['BOX_USD', 'خزينة دولار', 'USD']] as const) {
    const gl = await tx.account.findUniqueOrThrow({ where: { systemKey: key } });
    const exists = await tx.cashAccount.findUnique({ where: { glAccountId: gl.id } });
    if (exists) continue;
    await tx.cashAccount.create({ data: { id: newId(), kind: 'BOX', nameAr: name, currency, glAccountId: gl.id } });
    n++;
  }
  return n;
}

async function seedLists(tx: Db): Promise<number> {
  let n = 0;
  for (const [listType, items] of Object.entries(SEED_LISTS)) {
    let sort = 0;
    for (const it of items) {
      sort += 10;
      const exists = await tx.lookupItem.findFirst({ where: { listType, labelAr: it.labelAr, parentId: null } });
      if (exists) continue;
      const gl = it.gl ? await tx.account.findUniqueOrThrow({ where: { systemKey: it.gl } }) : null;
      await tx.lookupItem.create({
        data: { id: newId(), listType, labelAr: it.labelAr, code: it.code ?? null, sortOrder: sort, isSystem: true, glAccountId: gl?.id ?? null },
      });
      n++;
    }
  }
  return n;
}

async function seedStatuses(tx: Db): Promise<number> {
  let n = 0;
  let sort = 0;
  for (const s of CAR_STATUSES) {
    sort += 10;
    const exists = await tx.carStatus.findUnique({ where: { systemKey: s.systemKey } });
    if (exists) continue;
    await tx.carStatus.create({ data: { id: newId(), nameAr: s.nameAr, category: s.category, systemKey: s.systemKey, sortOrder: sort } });
    n++;
  }
  sort = 0;
  for (const c of CONTAINER_STATUSES) {
    sort += 10;
    let item = await tx.lookupItem.findFirst({ where: { listType: LIST_TYPES.CONTAINER_STATUS, code: c.code } });
    if (!item) {
      item = await tx.lookupItem.create({
        data: { id: newId(), listType: LIST_TYPES.CONTAINER_STATUS, labelAr: c.labelAr, code: c.code, sortOrder: sort, isSystem: true },
      });
      n++;
    }
    const target = c.cascadeTo ? await tx.carStatus.findUnique({ where: { systemKey: c.cascadeTo } }) : null;
    await tx.containerStatusMap.upsert({
      where: { containerStatusId: item.id },
      create: { containerStatusId: item.id, carStatusId: target?.id ?? null },
      update: {},
    });
  }
  return n;
}

async function seedSuppliers(tx: Db): Promise<number> {
  let n = 0;
  for (const s of SEED_SUPPLIERS) {
    const exists = await tx.supplier.findFirst({ where: { supplierType: s.type, name: s.name } });
    if (exists) continue;
    const auction = s.auctionCode
      ? await tx.lookupItem.findFirst({ where: { listType: LIST_TYPES.AUCTION, code: s.auctionCode } })
      : null;
    await tx.supplier.create({ data: { id: newId(), supplierType: s.type, name: s.name, auctionLookupId: auction?.id ?? null } });
    n++;
  }
  return n;
}

async function seedRoles(tx: Db): Promise<number> {
  let n = 0;
  for (const r of DEFAULT_ROLES) {
    const exists = await tx.role.findUnique({ where: { code: r.code } });
    if (exists) continue;
    const id = newId();
    await tx.role.create({
      data: {
        id, code: r.code, nameAr: r.nameAr, isSystem: true, isAdmin: r.isAdmin, discountLimitUsd: r.discountLimitUsd,
        dateWindowDaysBack: r.isAdmin ? 36500 : 0, dateWindowDaysForward: r.isAdmin ? 36500 : 0,
      },
    });
    await tx.rolePermission.createMany({ data: expand(r.matrix).map((p) => ({ roleId: id, ...p })) });
    await tx.roleFieldPermission.createMany({ data: r.fields.map((fieldKey) => ({ roleId: id, fieldKey })) });
    n++;
  }
  return n;
}

async function seedSettings(tx: Db): Promise<number> {
  let n = 0;
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    const exists = await tx.setting.findUnique({ where: { key } });
    if (exists) continue;
    await tx.setting.create({ data: { key, value: value as Prisma.InputJsonValue } });
    n++;
  }
  const anyRate = await tx.exchangeRate.findFirst();
  if (!anyRate) {
    await tx.exchangeRate.create({
      data: { id: newId(), effectiveDate: toDbDate(todayTripoli()), rate: String(DEFAULT_SETTINGS['rates.defaultLydPerUsd']), note: 'السعر الافتراضي عند التثبيت' },
    });
    n++;
  }
  return n;
}
