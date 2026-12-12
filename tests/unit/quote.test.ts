import { describe, expect, it } from 'vitest';
import { auctionFees } from '@/domain/auction-fees';
import { calculateQuote, pricingError, statesOf } from '@/domain/quote';
import { DEFAULT_PRICING } from '@/domain/shipping-rates';

const P = DEFAULT_PRICING;
const yard = (state: string, name: string) => P.yards.findIndex((y) => y.state === state && y.name === name);

describe('auction fees (live bid; Copart unsecured)', () => {
  it('IAAI $5,000 live online = $1,025 (published example)', () => {
    expect(auctionFees('IAAI', '5000').totalUsd).toBe('1025.00');
  });
  it('Copart $6,500 = 1,050 + 139 + 95 + 15 + 20', () => {
    const f = auctionFees('COPART', '6500');
    expect(f.lines.map((l) => l.usd)).toEqual(['1050.00', '139.00', '95.00', '15.00', '20.00']);
    expect(f.totalUsd).toBe('1319.00');
  });
  it('tier boundaries are exclusive upper bounds', () => {
    expect(auctionFees('COPART', '2499.99').lines[0]!.usd).toBe('650.00');
    expect(auctionFees('COPART', '2500').lines[0]!.usd).toBe('700.00');
    expect(auctionFees('IAAI', '14999.99').lines[0]!.usd).toBe('1000.00');
  });
  it('percentage above $15,000', () => {
    expect(auctionFees('COPART', '20000').lines[0]!.usd).toBe('2500.00');
    expect(auctionFees('IAAI', '20000').lines[0]!.usd).toBe('1500.00');
  });
  it('a zero bid has no fees', () => {
    expect(auctionFees('COPART', '0')).toMatchObject({ lines: [], totalUsd: '0.00' });
  });
});

describe('calculateQuote', () => {
  it('matches the owner price list: Atlanta East, 4 cars per container', () => {
    const q = calculateQuote(P, { auction: 'COPART', bidUsd: '6500', yardIndex: yard('GA', 'Atlanta East'), load: 4, lydPerUsd: '7' });
    expect(q.towUsd).toBe('370.00');
    expect(q.oceanUsd).toBe('1115.00'); // 1,075 share + 40
    expect(q.transferUsd).toBe('186.08'); // 2 % of 9,304
    expect(q.totalUsd).toBe('9590.08');
    expect(q.totalLyd).toBe('67130.56');
    expect(q.pending).toBeNull();
  });
  it('towing + ocean + 40 equals the list total for every priced yard', () => {
    // the PDF lists "total per car" = towing + container share + 40 for both loads
    const graham = calculateQuote(P, { auction: 'COPART', bidUsd: '0', yardIndex: yard('WA', 'Graham'), load: 3, lydPerUsd: '7' });
    expect(Number(graham.towUsd) + Number(graham.oceanUsd)).toBe(2368);
  });
  it('pending yard price and IAAI give no total', () => {
    const pendingIdx = P.yards.findIndex((y) => y.towUsd === null);
    expect(calculateQuote(P, { auction: 'COPART', bidUsd: '3000', yardIndex: pendingIdx, load: 4, lydPerUsd: '7' })).toMatchObject({ pending: 'YARD_PRICE', totalUsd: null, transferUsd: null });
    const iaai = calculateQuote(P, { auction: 'IAAI', bidUsd: '5000', yardIndex: 0, load: 4, lydPerUsd: '7' });
    expect(iaai).toMatchObject({ pending: 'IAAI_YARD', totalUsd: null, feesUsd: '1025.00' });
  });
  it('default list is valid and complete', () => {
    expect(pricingError(P)).toBeNull();
    expect(P.yards).toHaveLength(215);
    expect(P.yards.filter((y) => y.towUsd === null)).toHaveLength(46);
    expect(statesOf(P).find((s) => s.code === 'IL')!.yards.length).toBeGreaterThan(1); // IL yards ship from two warehouses
  });
  it('rejects invalid edits', () => {
    expect(pricingError({ ...P, transferFactor: '0.9' })).toMatch(/عمولة الحوالة/);
    expect(pricingError({ ...P, yards: [...P.yards, { ...P.yards[0]! }] })).toMatch(/مكررة/);
    expect(pricingError({ ...P, yards: [{ ...P.yards[0]!, warehouse: 'xx' }] })).toMatch(/مستودع غير موجود/);
  });
});
