import { requireActorPage } from '@/lib/session';
import { dashboard, dashboardCharts } from '@/services/reports.service';
import { plain } from '@/lib/json';
import { DashboardClient } from './dashboard-client';

export default async function DashboardPage() {
  const actor = await requireActorPage();
  const [d, c] = await Promise.all([dashboard(actor, {}), dashboardCharts(actor)]);
  return <DashboardClient name={actor.fullName} initial={plain(d)} charts={c.series} showProfit={actor.fields.has('profit.view')} />;
}
