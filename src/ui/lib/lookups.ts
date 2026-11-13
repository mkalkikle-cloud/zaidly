'use client';
import { useEffect, useState } from 'react';
import { api } from './api-client';
import type { FormLookups } from '@/services/lookups.service';
import type { Serialized } from '@/lib/json';

export type Lookups = Serialized<FormLookups>;
let cache: { at: number; data: Lookups } | null = null;

export function useLookups(): Lookups | null {
  const [data, setData] = useState<Lookups | null>(cache && Date.now() - cache.at < 120000 ? cache.data : null);
  useEffect(() => {
    if (cache && Date.now() - cache.at < 120000) return;
    api<Lookups>('GET', '/api/lookups').then((d) => {
      cache = { at: Date.now(), data: d };
      setData(d);
    }).catch(() => undefined);
  }, []);
  return data;
}

export function invalidateLookups() {
  cache = null;
}

export const opts = (items: Array<{ id: string; labelAr?: string; name?: string; nameAr?: string; fullName?: string }>) =>
  items.map((i) => ({ value: i.id, label: i.labelAr ?? i.name ?? i.nameAr ?? i.fullName ?? '' }));
