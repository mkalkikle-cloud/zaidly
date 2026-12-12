import { requireActorPage } from '@/lib/session';
import { pricingForStaff } from '@/services/website.service';
import { plain } from '@/lib/json';
import { PricingClient } from './pricing-client';

export default async function WebsitePricingPage() {
  const actor = await requireActorPage();
  return <PricingClient data={plain(await pricingForStaff(actor))} />;
}
