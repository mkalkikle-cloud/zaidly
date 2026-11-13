import { requireActorPage } from '@/lib/session';
import { requirePermission } from '@/services/actor';
import { allLists, getSettingsMap, listRates, listStatuses } from '@/services/settings.service';
import { prisma } from '@/lib/db';
import { plain } from '@/lib/json';
import { SettingsClient } from './settings-client';

export default async function SettingsPage() {
  const actor = await requireActorPage();
  requirePermission(actor, 'SETTINGS', 'view');
  const [settings, rates, lists, statuses, cascade, holidays, expenseAccounts] = await Promise.all([
    getSettingsMap(), listRates(), allLists(), listStatuses(true), prisma.containerStatusMap.findMany(), prisma.usHoliday.findMany({ orderBy: { date: 'desc' } }),
    prisma.account.findMany({ where: { type: 'EXPENSE', isPostable: true, isActive: true }, orderBy: { code: 'asc' } }),
  ]);
  return <SettingsClient settings={plain(settings)} rates={plain(rates)} lists={plain(lists)} statuses={plain(statuses)} cascade={plain(cascade)} holidays={plain(holidays)} expenseAccounts={plain(expenseAccounts)} />;
}
