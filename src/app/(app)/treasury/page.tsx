import { requireActorPage } from '@/lib/session';
import { requirePermission } from '@/services/actor';
import { listCashAccounts, listTransfers } from '@/services/treasury.service';
import { plain } from '@/lib/json';
import { TreasuryClient } from './treasury-client';

export default async function TreasuryPage() {
  const actor = await requireActorPage();
  requirePermission(actor, 'TREASURY', 'view');
  const [accounts, transfers] = await Promise.all([listCashAccounts(true), listTransfers(100)]);
  return <TreasuryClient accounts={plain(accounts)} transfers={plain(transfers)} />;
}
