import { describe, expect, it } from 'vitest';
import { toWhatsAppNumber } from '@/domain/phone';

describe('toWhatsAppNumber', () => {
  it.each([
    ['0915555779', '218915555779'],
    ['0935644457', '218935644457'],
    ['091-555 5779', '218915555779'],
    ['915555779', '218915555779'],
    ['+218915555779', '218915555779'],
    ['00218915555779', '218915555779'],
    ['218915555779', '218915555779'],
    ['+1 (555) 123-4567', '15551234567'],
    ['', ''],
    [null, ''],
  ])('%s → %s', (input, out) => expect(toWhatsAppNumber(input)).toBe(out));
});
