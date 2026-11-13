import { prisma } from '@/lib/db';
import { todayRate } from './settings.service';

/** Everything a form needs for its dropdowns, in one round trip. */
export async function formLookups() {
  const [items, statuses, suppliers, cashAccounts, employees, rate] = await Promise.all([
    prisma.lookupItem.findMany({ where: { deletedAt: null, isActive: true }, orderBy: [{ sortOrder: 'asc' }, { labelAr: 'asc' }], select: { id: true, listType: true, labelAr: true, code: true, parentId: true } }),
    prisma.carStatus.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' }, select: { id: true, nameAr: true, category: true, systemKey: true, sortOrder: true } }),
    prisma.supplier.findMany({ where: { deletedAt: null, isActive: true }, orderBy: [{ supplierType: 'asc' }, { name: 'asc' }], select: { id: true, name: true, supplierType: true, auctionLookupId: true } }),
    prisma.cashAccount.findMany({ where: { deletedAt: null, isActive: true }, orderBy: { nameAr: 'asc' }, select: { id: true, nameAr: true, currency: true, kind: true } }),
    prisma.employee.findMany({ where: { deletedAt: null, isActive: true }, orderBy: { fullName: 'asc' }, select: { id: true, fullName: true } }),
    todayRate(),
  ]);
  const by = (t: string) => items.filter((i) => i.listType === t);
  return {
    auctions: by('AUCTION'), makes: by('MAKE'), models: by('MODEL'), damageTypes: by('DAMAGE_TYPE'), portsLoading: by('PORT_LOADING'), portsArrival: by('PORT_ARRIVAL'),
    paymentMethods: by('PAYMENT_METHOD'), expenseCategories: by('EXPENSE_CATEGORY'), fineTypes: by('FINE_TYPE'), containerStatuses: by('CONTAINER_STATUS'), cities: by('CITY'),
    statuses, suppliers, cashAccounts, employees, todayRate: rate,
  };
}
export type FormLookups = Awaited<ReturnType<typeof formLookups>>;
