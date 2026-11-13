'use client';
import * as T from '@radix-ui/react-tabs';
import { cn } from '../lib/cn';

export function Tabs({ tabs, value, onValueChange, children }: { tabs: Array<{ value: string; label: React.ReactNode }>; value: string; onValueChange: (v: string) => void; children?: React.ReactNode }) {
  return (
    <T.Root dir="rtl" value={value} onValueChange={onValueChange}>
      <T.List className="mb-3 flex flex-wrap gap-1 border-b">
        {tabs.map((t) => (
          <T.Trigger key={t.value} value={t.value} className={cn('-mb-px border-b-2 border-transparent px-3 py-2 text-sm font-semibold text-muted-foreground data-[state=active]:border-primary data-[state=active]:text-foreground')}>
            {t.label}
          </T.Trigger>
        ))}
      </T.List>
      {children}
    </T.Root>
  );
}
export const TabPanel = T.Content;
