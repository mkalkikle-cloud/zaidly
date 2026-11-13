import { z } from '@/lib/zod-ar';
import { zMoney } from '@/lib/validators';

export const roleSchema = z.object({
  nameAr: z.string().trim().min(2).max(60),
  discountLimitUsd: zMoney,
  dateWindowDaysBack: z.number().int().min(0).max(3650),
  dateWindowDaysForward: z.number().int().min(0).max(3650),
  permissions: z.array(z.object({ module: z.string(), action: z.string() })).max(500),
  fields: z.array(z.string()).max(20),
  version: z.number().int().optional(),
});
