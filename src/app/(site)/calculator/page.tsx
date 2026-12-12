import type { Metadata } from 'next';
import { calculatorData } from '@/services/website.service';
import { SectionTitle } from '@/ui/site/chrome';
import { CalculatorClient } from './calculator-client';

export const metadata: Metadata = { title: 'حاسبة التكلفة لين طرابلس' };

export default async function CalculatorPage() {
  const { pricing, lydPerUsd } = await calculatorData();
  return (
    <div className="mx-auto max-w-6xl px-4 pt-10">
      <SectionTitle title="حاسبة التكلفة لين طرابلس" sub="اختار المزاد والساحة وطريقة التحميل، وتطلعلك التكلفة كاملة بالدولار والدينار قبل ما تزايد" />
      <CalculatorClient pricing={pricing} lydPerUsd={lydPerUsd} />
    </div>
  );
}
