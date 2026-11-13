import { describe, expect, it } from 'vitest';
import { toLatinDigits, formatThousands } from '@/ui/components/money';
import { dmyToIso, isoToDmy } from '@/ui/components/date-input';
import { Errors } from '@/lib/errors';
import { plain } from '@/lib/json';
import { Prisma } from '@prisma/client';

describe('shared UI helpers', () => {
  it('converts Arabic-Indic digits typed on Arabic keyboards', () => {
    expect(toLatinDigits('١٢٣٤٫٥٠')).toBe('1234.50');
    expect(toLatinDigits('۱۲۳')).toBe('123');
  });
  it('formats thousands while typing', () => {
    expect(formatThousands('1234567.5')).toBe('1,234,567.5');
  });
  it('DD/MM/YYYY ↔ ISO', () => {
    expect(dmyToIso('5/1/2026')).toBe('2026-01-05');
    expect(dmyToIso('30/02/2026')).toBeNull();
    expect(isoToDmy('2026-10-20')).toBe('20/10/2026');
  });
  it('optimistic-lock conflict carries a clear Arabic message and 409', () => {
    const e = Errors.conflict();
    expect(e.status).toBe(409);
    expect(e.messageAr).toMatch(/مستخدم آخر/);
  });
  it('serializes Decimal/BigInt/Date for the client', () => {
    expect(plain({ a: new Prisma.Decimal('12.50'), b: 5n, c: new Date('2026-01-01T00:00:00Z') })).toEqual({ a: '12.5', b: '5', c: '2026-01-01T00:00:00.000Z' });
  });
});
