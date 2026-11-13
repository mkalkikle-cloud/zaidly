import { requireActorPage } from '@/lib/session';
import { liveBalanceSheet } from '@/services/reports.service';
import { LiveBalance } from './live-balance';

export default async function BalanceSheetPage() {
  const actor = await requireActorPage();
  const d = await liveBalanceSheet(actor);
  return <LiveBalance initial={d} />;
}
