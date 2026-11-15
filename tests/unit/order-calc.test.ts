import { describe, expect, it } from 'vitest';
import { allocate, checkContainerNo, checkVin, computeOrder, daysUntilArrival, type OrderCalcInput } from '@/domain/order-calc';
import { sum } from '@/domain/money';

const golden: OrderCalcInput = {
  k: 4200, l: 1050, m: 350, p: 1800, customsMode: 'ESTIMATE', customsRate: '0.20', customsActualUsd: 0, s: 400, t: 150, u: 800,
  companyFinesUsd: 0, dealCurrency: 'USD', salePrice: 11500, approvedDiscounts: 0, saleRate: '6.5', customerFines: 0, paid: 5000,
  purchaseDate: '2026-10-15', deadlineDays: 3,
};

describe('golden calculation (§20.2)', () => {
  it('reproduces the Excel example row exactly', () => {
    const r = computeOrder(golden);
    expect(r.n.toFixed(2)).toBe('5600.00');
    expect(r.q.toFixed(2)).toBe('7400.00');
    expect(r.r.toFixed(2)).toBe('1480.00');
    expect(r.v.toFixed(2)).toBe('10230.00');
    expect(r.x!.toFixed(2)).toBe('1270.00');
    expect(r.y!.times(100).toFixed(2)).toBe('11.04');
    expect(r.ab.toFixed(2)).toBe('5000.00');
    expect(r.ac.toFixed(2)).toBe('6500.00');
    expect(r.ad).toBe('2026-10-20');
  });
});

describe('formula edge cases', () => {
  it('no container → P = 0', () => {
    const r = computeOrder({ ...golden, p: 0 });
    expect(r.q.toFixed(2)).toBe('5600.00');
    expect(r.r.toFixed(2)).toBe('1120.00');
  });
  it('empty sale price → X and Y are blank (Excel "")', () => {
    const r = computeOrder({ ...golden, salePrice: 0, paid: 0 });
    expect(r.x).toBeNull();
    expect(r.y).toBeNull();
    expect(r.ac.toFixed(2)).toBe('0.00');
  });
  it('payments with no sale price show as credit (negative AC)', () => {
    expect(computeOrder({ ...golden, salePrice: 0, paid: 1000 }).ac.toFixed(2)).toBe('-1000.00');
  });
  it('customs override uses the actual amount', () => {
    const r = computeOrder({ ...golden, customsMode: 'ACTUAL', customsActualUsd: '1350.55' });
    expect(r.r.toFixed(2)).toBe('1350.55');
    expect(r.v.toFixed(2)).toBe('10100.55');
  });
  it('approved discounts reduce W(net), profit, and remaining', () => {
    const r = computeOrder({ ...golden, approvedDiscounts: 500 });
    expect(r.wNet.toFixed(2)).toBe('11000.00');
    expect(r.x!.toFixed(2)).toBe('770.00');
    expect(r.ac.toFixed(2)).toBe('6000.00');
  });
  it('company fines add to V; customer fines add to AC', () => {
    const r = computeOrder({ ...golden, companyFinesUsd: 120, customerFines: 75 });
    expect(r.v.toFixed(2)).toBe('10350.00');
    expect(r.x!.toFixed(2)).toBe('1150.00');
    expect(r.ac.toFixed(2)).toBe('6575.00');
  });
  it('LYD deal: W in LYD, profit converted at the sale rate', () => {
    const r = computeOrder({ ...golden, dealCurrency: 'LYD', salePrice: 74750, saleRate: '6.5', paid: 32500 });
    expect(r.wNetUsd.toFixed(2)).toBe('11500.00');
    expect(r.x!.toFixed(2)).toBe('1270.00');
    expect(r.ac.toFixed(2)).toBe('42250.00');
  });
  it('customs rounding is half-up to cents', () => {
    expect(computeOrder({ ...golden, k: '0.03', l: 0, m: 0, p: 0, customsRate: '0.5' }).r.toFixed(2)).toBe('0.02');
  });
});

describe('container allocation', () => {
  const cars = (n: number) => Array.from({ length: n }, (_, i) => ({ orderId: `o${i}`, orderNo: `CL-2026-${String(i + 1).padStart(4, '0')}`, basis: (i + 1) * 1000 }));
  it('equal split reconciles exactly with remainder on last car', () => {
    const a = allocate('1800', cars(7), 'EQUAL');
    expect(sum([...a.values()]).toFixed(2)).toBe('1800.00');
    expect(a.get('o0')!.toFixed(2)).toBe('257.14');
    expect(a.get('o6')!.toFixed(2)).toBe('257.16');
  });
  it('single car gets the whole container (golden P = 1800)', () => {
    expect(allocate('1800', cars(1), 'EQUAL').get('o0')!.toFixed(2)).toBe('1800.00');
  });
  it('zero cars → nothing allocated', () => {
    expect(allocate('1800', [], 'EQUAL').size).toBe(0);
  });
  it('by value is proportional and exact', () => {
    const a = allocate('1000', cars(3), 'BY_VALUE');
    expect(a.get('o0')!.toFixed(2)).toBe('166.67');
    expect(a.get('o1')!.toFixed(2)).toBe('333.33');
    expect(a.get('o2')!.toFixed(2)).toBe('500.00');
    expect(sum([...a.values()]).toFixed(2)).toBe('1000.00');
  });
  it('manual must sum to the total', () => {
    const c = cars(2).map((x, i) => ({ ...x, manual: i === 0 ? '700' : '300' }));
    expect(allocate('1000', c, 'MANUAL').get('o0')!.toFixed(2)).toBe('700.00');
    expect(() => allocate('1001', c, 'MANUAL')).toThrow(/MISMATCH/);
  });
  it('days until arrival', () => {
    expect(daysUntilArrival('2026-12-10', '2026-11-13')).toBe(27);
    expect(daysUntilArrival(null, '2026-11-13')).toBeNull();
  });
});

describe('identifiers', () => {
  it('VIN rules', () => {
    expect(checkVin('1HGCV1F30LA000000').ok).toBe(true);
    expect(checkVin('1HGCV1F3OLA000000').error).toMatch(/I أو O أو Q/);
    expect(checkVin('ABC').error).toMatch(/17/);
    expect(checkVin('1M8GDM9AXKP042788')).toEqual({ ok: true }); // valid check digit
    expect(checkVin('1M8GDM9A1KP042788').warning).toMatch(/خانة التحقق/);
    expect(checkVin('WVWZZZ1JZXW000001').warning).toBeUndefined(); // non-NA: no check
  });
  it('ISO 6346 container numbers', () => {
    expect(checkContainerNo('CSQU3054383')).toEqual({ ok: true });
    expect(checkContainerNo('MSKU1234567').ok).toBe(true);
    expect(checkContainerNo('MSK1234567').ok).toBe(false);
    expect(checkContainerNo('CSQU3054384').warning).toMatch(/ISO 6346/);
  });
});
