import { z } from './zod-ar';
import { isIsoDate } from '@/domain/dates';
import { dec } from '@/domain/money';

export const zId = z.string().uuid({ message: 'معرّف غير صالح' });
export const zDate = z.string().refine(isIsoDate, { message: 'تاريخ غير صالح' });
export const zCurrency = z.enum(['USD', 'LYD']);
/** Money as string, ≥ 0, at most 2 decimals. */
export const zMoney = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim().replace(/,/g, ''))
  .refine((s) => /^\d+(\.\d{1,2})?$/.test(s), { message: 'أدخل مبلغاً صحيحاً (رقمان عشريان كحد أقصى)' });
/** Optional money: blank input ('' or null) means "not entered". */
export const zOptMoney = z.preprocess((v) => (v === '' || v === null ? undefined : v), zMoney.optional());
export const zPositiveMoney = zMoney.refine((s) => dec(s).gt(0), { message: 'يجب أن يكون المبلغ أكبر من صفر' });
export const zRate = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((s) => /^\d+(\.\d{1,6})?$/.test(s) && dec(s).gt(0), { message: 'سعر صرف غير صالح' });
export const zVersion = z.number().int().positive();
export const zText = (max = 500) => z.string().trim().max(max);
export const zOptText = (max = 2000) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));
export const zReason = z.string().trim().min(3, { message: 'يجب كتابة السبب (3 أحرف على الأقل)' }).max(500);
