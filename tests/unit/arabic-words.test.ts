import { describe, expect, it } from 'vitest';
import { amountInArabicWords, integerToArabicWords } from '@/domain/arabic-words';

describe('amount in Arabic words', () => {
  it('integers', () => {
    expect(integerToArabicWords(5000)).toBe('خمسة آلاف');
    expect(integerToArabicWords(11500)).toBe('أحد عشر ألفاً وخمسمائة');
    expect(integerToArabicWords(2025)).toBe('ألفان وخمسة وعشرون');
    expect(integerToArabicWords(1000000)).toBe('مليون');
    expect(integerToArabicWords(123)).toBe('مائة وثلاثة وعشرون');
  });
  it('USD and LYD with fractions', () => {
    expect(amountInArabicWords('5000', 'USD')).toBe('فقط خمسة آلاف دولار لا غير');
    expect(amountInArabicWords('1', 'USD')).toBe('فقط دولار واحد لا غير');
    expect(amountInArabicWords('13000.50', 'LYD')).toBe('فقط ثلاثة عشر ألف دينار ليبي وخمسمائة درهم لا غير');
    expect(amountInArabicWords('3', 'LYD')).toBe('فقط ثلاثة دنانير ليبية لا غير');
    expect(amountInArabicWords('11500', 'USD')).toBe('فقط أحد عشر ألفاً وخمسمائة دولار لا غير');
    expect(amountInArabicWords('25', 'USD')).toBe('فقط خمسة وعشرون دولاراً لا غير');
    expect(amountInArabicWords('10.25', 'USD')).toBe('فقط عشرة دولارات وخمسة وعشرون سنتاً لا غير');
  });
});
