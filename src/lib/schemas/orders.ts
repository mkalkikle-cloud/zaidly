import { z } from '@/lib/zod-ar';
import { zDate, zMoney, zRate } from '@/lib/validators';

export const orderSchema = z.object({
  purchaseDate: zDate,
  auctionId: z.string().uuid({ message: 'اختر المزاد' }),
  lotNo: z.string().trim().min(1).max(30),
  vin: z.string().trim().min(17, { message: 'رقم الشاصي 17 خانة' }).max(20),
  modelYear: z.coerce.number().int(),
  makeId: z.string().uuid().optional().nullable(),
  modelId: z.string().uuid().optional().nullable(),
  modelText: z.string().max(60).optional().nullable(),
  damageTypeId: z.string().uuid().optional().nullable(),
  yardLocation: z.string().max(120).optional().nullable(),
  containerId: z.string().uuid().optional().nullable(),
  customerId: z.string().uuid().optional().nullable(),
  portOfArrivalId: z.string().uuid().optional().nullable(),
  dealCurrency: z.enum(['USD', 'LYD']),
  salePrice: zMoney.optional(),
  salesEmployeeId: z.string().uuid().optional().nullable(),
  internalNotes: z.string().max(2000).optional().nullable(),
  version: z.number().int().optional(),
  costs: z.object({ k: zMoney.optional(), l: zMoney.optional(), m: zMoney.optional(), s: zMoney.optional(), t: zMoney.optional(), u: zMoney.optional() }).optional(),
});

export const costSchema = z.object({
  costType: z.enum(['BID', 'AUCTION_FEE', 'US_TOWING', 'CUSTOMS_ACTUAL', 'PORT_CLEARANCE', 'LOCAL_TRANSPORT', 'REPAIR']),
  businessDate: zDate,
  amount: zMoney,
  currency: z.enum(['USD', 'LYD']),
  exchangeRate: zRate.optional().nullable(),
  settlement: z.enum(['PAYABLE', 'CASH']),
  supplierId: z.string().uuid().optional().nullable(),
  cashAccountId: z.string().uuid().optional().nullable(),
  description: z.string().max(300).optional().nullable(),
  version: z.number().int().optional(),
});

export const containerSchema = z.object({
  containerNo: z.string().trim().min(10).max(14),
  bookingNo: z.string().max(40).optional().nullable(),
  shippingLineSupplierId: z.string().uuid().optional().nullable(),
  portOfLoadingId: z.string().uuid().optional().nullable(),
  portOfArrivalId: z.string().uuid().optional().nullable(),
  etd: zDate.optional().nullable(),
  eta: zDate.optional().nullable(),
  statusId: z.string().uuid(),
  totalShippingCost: zMoney,
  currency: z.enum(['USD', 'LYD']),
  exchangeRate: zRate.optional().nullable(),
  costBusinessDate: zDate.optional().nullable(),
  allocationMethod: z.enum(['EQUAL', 'BY_VALUE', 'MANUAL']),
  notes: z.string().max(2000).optional().nullable(),
  manualShares: z.record(z.string().uuid(), zMoney).optional(),
  version: z.number().int().optional(),
});
