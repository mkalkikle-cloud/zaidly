import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { pricingForStaff, updatePricing } from '@/services/website.service';

const money = z.string().trim().max(12);
const schema = z.object({
  version: z.number().int().positive().nullable(),
  pricing: z.object({
    listDate: z.string().max(10),
    serviceFeeUsd: money,
    transferFactor: z.string().trim().max(8),
    extraPerCarUsd: money,
    warehouses: z.array(z.object({ code: z.string().max(20), nameAr: z.string().max(60), nameEn: z.string().max(60).default(''), threeCarUsd: money, fourCarUsd: money })).max(30),
    yards: z.array(z.object({ state: z.string().max(2), stateName: z.string().max(40), name: z.string().max(80), warehouse: z.string().max(20), towUsd: money.nullable() })).max(1500),
  }),
});
export const GET = route({}, async ({ actor }) => pricingForStaff(actor));
export const PUT = route({ schema }, async ({ actor, input }) => updatePricing(actor, input.pricing, input.version));
