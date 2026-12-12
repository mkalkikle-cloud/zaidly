import type { Metadata } from 'next';
import { SectionTitle } from '@/ui/site/chrome';
import { FindCarClient } from './find-car-client';

export const metadata: Metadata = { title: 'دورلي على سيارة' };

export default function FindCarPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-10">
      <SectionTitle title="دورلي على سيارة" sub="دوّر بنفسك في مزادات أمريكا، ولا خلي فريقنا يدورلك ويبعتلك خيارات مع رأي الخبير" />
      <FindCarClient />
    </div>
  );
}
