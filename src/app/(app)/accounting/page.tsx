import { requireActorPage } from '@/lib/session';
import { requirePermission } from '@/services/actor';
import { chartOfAccounts, trialBalance } from '@/services/accounting/engine';
import { listPeriods } from '@/services/accounting/accounting.service';
import { prisma } from '@/lib/db';
import { plain } from '@/lib/json';
import { AccountingClient } from './accounting-client';

export default async function AccountingPage() {
  const actor = await requireActorPage();
  requirePermission(actor, 'ACCOUNTING', 'view');
  const [accounts, tb, periods, cash, openingDone] = await Promise.all([chartOfAccounts(), trialBalance(prisma), listPeriods(), prisma.cashAccount.findMany({ where: { deletedAt: null } }), prisma.journalEntry.count({ where: { sourceType: 'OPENING', isActive: true } })]);
  return <AccountingClient accounts={plain(accounts)} tb={tb} periods={plain(periods)} cash={plain(cash)} openingDone={openingDone > 0} />;
}
