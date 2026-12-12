import type { Metadata } from 'next';
import { publicListings } from '@/services/website.service';
import { SectionTitle } from '@/ui/site/chrome';
import { MarketClient } from './market-client';

export const metadata: Metadata = { title: 'سوق السيارات' };

export default async function MarketPage() {
  const listings = await publicListings();
  return (
    <div className="mx-auto max-w-6xl px-4 pt-10">
      <SectionTitle title="سوق السيارات" sub="سيارات شريناها من المزادات: احجز وهي في البحر، ولا استلم اللي وصلت ليبيا" />
      <MarketClient listings={listings} />
    </div>
  );
}
