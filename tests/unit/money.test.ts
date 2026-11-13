import { describe, expect, it } from 'vitest';
import { convert, dec, formatMoney, formatNumber, round2, sum, exchange } from '@/domain/money';

describe('money', () => {
  it('never uses floating point: 0.1 + 0.2 = 0.3 exactly', () => {
    expect(sum(['0.1', '0.2']).toString()).toBe('0.3');
  });
  it('rounds half-up to 2 dp', () => {
    expect(round2('1.005').toFixed(2)).toBe('1.01');
    expect(round2('-1.005').toFixed(2)).toBe('-1.01');
    expect(round2('2.344').toFixed(2)).toBe('2.34');
  });
  it('converts USD at a frozen rate', () => {
    const c = convert('5000', 'USD', '6.5');
    expect(c.amountUsd.toFixed(2)).toBe('5000.00');
    expect(c.amountLyd.toFixed(2)).toBe('32500.00');
  });
  it('converts LYD at a frozen rate', () => {
    const c = convert('1000', 'LYD', '6.5');
    expect(c.amountLyd.toFixed(2)).toBe('1000.00');
    expect(c.amountUsd.toFixed(2)).toBe('153.85');
  });
  it('rejects non-positive rate', () => {
    expect(() => convert('1', 'USD', '0')).toThrow();
  });
  it('formats numbers and money', () => {
    expect(formatNumber('1234567.891')).toBe('1,234,567.89');
    expect(formatMoney('1500', 'USD')).toBe('$ 1,500.00');
    expect(formatMoney('1500', 'LYD')).toBe('1,500.00 د.ل');
    expect(formatNumber('-1000')).toBe('-1,000.00');
  });
  it('parses thousands separators', () => {
    expect(dec('1,250.50').toFixed(2)).toBe('1250.50');
  });
  it('exchanges between currencies', () => {
    expect(exchange('100', 'USD', 'LYD', '6.5').toFixed(2)).toBe('650.00');
    expect(exchange('650', 'LYD', 'USD', '6.5').toFixed(2)).toBe('100.00');
  });
});
