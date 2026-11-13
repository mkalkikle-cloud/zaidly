import { z } from '@/lib/zod-ar';
import { zDate, zMoney, zPositiveMoney, zRate } from '@/lib/validators';

export const customerSchema = z.object({
  name: z.string().trim().min(2).max(120), phone1: z.string().max(30).optional().nullable(), phone2: z.string().max(30).optional().nullable(),
  nationalId: z.string().max(40).optional().nullable(), cityId: z.string().uuid().optional().nullable(), cityText: z.string().max(60).optional().nullable(),
  address: z.string().max(300).optional().nullable(), notes: z.string().max(2000).optional().nullable(), version: z.number().int().optional(),
});
export const paymentSchema = z.object({
  kind: z.enum(['RECEIPT', 'REFUND']).optional(), customerId: z.string().uuid(), orderId: z.string().uuid().optional().nullable(), businessDate: zDate,
  amount: zPositiveMoney, currency: z.enum(['USD', 'LYD']), exchangeRate: zRate.optional().nullable(), paymentMethodId: z.string().uuid().optional().nullable(),
  cashAccountId: z.string().uuid({ message: 'اختر الخزينة' }), notes: z.string().max(500).optional().nullable(), version: z.number().int().optional(),
});
export const fineSchema = z.object({
  orderId: z.string().uuid().optional().nullable(), containerId: z.string().uuid().optional().nullable(), fineTypeId: z.string().uuid({ message: 'اختر نوع الغرامة' }), businessDate: zDate,
  amount: zPositiveMoney, currency: z.enum(['USD', 'LYD']), exchangeRate: zRate.optional().nullable(), chargedTo: z.enum(['COMPANY', 'CUSTOMER']), settlement: z.enum(['PAYABLE', 'CASH']),
  supplierId: z.string().uuid().optional().nullable(), cashAccountId: z.string().uuid().optional().nullable(), attachmentId: z.string().uuid().optional().nullable(), note: z.string().max(500).optional().nullable(), version: z.number().int().optional(),
});
export const expenseSchema = z.object({
  businessDate: zDate, categoryId: z.string().uuid({ message: 'اختر البند' }), description: z.string().trim().min(1).max(300), amount: zPositiveMoney, currency: z.enum(['USD', 'LYD']),
  exchangeRate: zRate.optional().nullable(), cashAccountId: z.string().uuid({ message: 'اختر الخزينة' }), attachmentId: z.string().uuid().optional().nullable(), notes: z.string().max(1000).optional().nullable(), version: z.number().int().optional(),
});
export const supplierSchema = z.object({
  supplierType: z.enum(['AUCTION', 'SHIPPING_LINE', 'CLEARANCE_AGENT', 'TRANSPORTER', 'OTHER']), name: z.string().trim().min(2).max(120), phone: z.string().max(30).optional().nullable(),
  notes: z.string().max(1000).optional().nullable(), defaultCurrency: z.enum(['USD', 'LYD']), isActive: z.boolean().optional(), version: z.number().int().optional(),
});
export const supplierPaymentSchema = z.object({
  id: z.string().uuid().optional(), version: z.number().int().optional(), supplierId: z.string().uuid(), businessDate: zDate, amount: zPositiveMoney, currency: z.enum(['USD', 'LYD']),
  exchangeRate: zRate.optional().nullable(), cashAccountId: z.string().uuid(), isAdvance: z.boolean().optional(), orderId: z.string().uuid().optional().nullable(), notes: z.string().max(500).optional().nullable(),
});
export const employeeSchema = z.object({
  userId: z.string().uuid().optional().nullable(), fullName: z.string().trim().min(2).max(120), phone: z.string().max(30).optional().nullable(), jobTitle: z.string().max(80).optional().nullable(),
  hireDate: zDate.optional().nullable(), salaryAmount: zMoney, salaryCurrency: z.enum(['USD', 'LYD']), commissionAmount: zMoney.optional().nullable(), commissionCurrency: z.enum(['USD', 'LYD']).optional().nullable(),
  isActive: z.boolean().optional(), version: z.number().int().optional(),
});
export const domesticSchema = z.object({
  id: z.string().uuid().optional(), version: z.number().int().optional(), destinationCityId: z.string().uuid().optional().nullable(), destinationText: z.string().max(120).optional().nullable(),
  carrierName: z.string().max(120).optional().nullable(), driverName: z.string().max(120).optional().nullable(), driverPhone: z.string().max(30).optional().nullable(), costAmount: zMoney,
  currency: z.enum(['USD', 'LYD']), exchangeRate: zRate.optional().nullable(), payer: z.enum(['COMPANY', 'CUSTOMER_DIRECT']), settlement: z.enum(['PAYABLE', 'CASH']),
  supplierId: z.string().uuid().optional().nullable(), cashAccountId: z.string().uuid().optional().nullable(), businessDate: zDate,
});
