'use client';
import { DateInput } from './date-input';
import { Input } from './input';

/** Business date + time in Tripoli; value is an ISO string with +02:00 offset. */
export function DateTimeInput({ value, onChange }: { value: string; onChange: (iso: string) => void }) {
  const [d, t] = splitTripoli(value);
  return (
    <div className="grid grid-cols-[1fr_7rem] gap-2">
      <DateInput value={d} onChange={(nd) => nd && onChange(`${nd}T${t}:00+02:00`)} />
      <Input type="time" dir="ltr" className="num" value={t} onChange={(e) => onChange(`${d}T${e.target.value || '12:00'}:00+02:00`)} />
    </div>
  );
}

export function nowTripoliIso(): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tripoli', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
  const g = (k: string) => p.find((x) => x.type === k)?.value ?? '00';
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour') === '24' ? '00' : g('hour')}:${g('minute')}:00+02:00`;
}

export function splitTripoli(iso: string): [string, string] {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tripoli', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(iso));
  const g = (k: string) => p.find((x) => x.type === k)?.value ?? '00';
  return [`${g('year')}-${g('month')}-${g('day')}`, `${g('hour') === '24' ? '00' : g('hour')}:${g('minute')}`];
}
