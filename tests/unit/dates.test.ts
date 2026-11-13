import { describe, expect, it } from 'vitest';
import { addUsBusinessDays, diffDays, formatDate, parseUserDate, todayTripoli, isIsoDate } from '@/domain/dates';

describe('dates', () => {
  it('golden: 15/10/2026 + 3 US business days = 20/10/2026', () => {
    expect(addUsBusinessDays('2026-10-15', 3)).toBe('2026-10-20');
  });
  it('skips weekends starting on Friday', () => {
    expect(addUsBusinessDays('2026-10-16', 1)).toBe('2026-10-19');
  });
  it('starting on Saturday', () => {
    expect(addUsBusinessDays('2026-10-17', 3)).toBe('2026-10-21');
  });
  it('n = 0 returns start (Excel WORKDAY semantics)', () => {
    expect(addUsBusinessDays('2026-10-17', 0)).toBe('2026-10-17');
  });
  it('honours optional holidays', () => {
    expect(addUsBusinessDays('2026-10-15', 3, new Set(['2026-10-19']))).toBe('2026-10-21');
  });
  it('formats DD/MM/YYYY and parses back', () => {
    expect(formatDate('2026-10-20')).toBe('20/10/2026');
    expect(parseUserDate('20/10/2026')).toBe('2026-10-20');
    expect(parseUserDate('31/02/2026')).toBeNull();
  });
  it('today in Tripoli differs from UTC near midnight', () => {
    // 2026-10-20 23:30 UTC = 2026-10-21 01:30 Tripoli (UTC+2)
    expect(todayTripoli(new Date('2026-10-20T23:30:00Z'))).toBe('2026-10-21');
  });
  it('diffDays / iso check', () => {
    expect(diffDays('2026-11-13', '2026-12-10')).toBe(27);
    expect(isIsoDate('2026-13-01')).toBe(false);
  });
});
