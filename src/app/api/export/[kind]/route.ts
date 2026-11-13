import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zDate } from '@/lib/validators';
import { prisma } from '@/lib/db';
import { Errors } from '@/lib/errors';
import { requirePermission, hasField } from '@/services/actor';
import { audit } from '@/services/audit.service';
import { buildWorkbook, fileResponse, MONEY_FMT, XLSX_MIME, type SheetSpec } from '@/services/export.service';
import { tablePdf } from '@/services/pdf/documents.service';
import { pdfResponse } from '@/lib/pdf-response';
import { listOrders } from '@/services/orders-query.service';
import { listCustomers } from '@/services/customers.service';
import { listPayments } from '@/services/payments.service';
import { listExpenses } from '@/services/expenses.service';
import { listFines } from '@/services/fines.service';
import { profitReport, receivablesAging, incomeStatement, balanceSheet, cashFlow } from '@/services/reports.service';
import { trialBalance } from '@/services/accounting/engine';
import type { Module } from '@/domain/permissions';
import { formatDate } from '@/domain/dates';

const schema = z.object({
  format: z.enum(['xlsx', 'pdf']), ids: z.string().max(20000).optional(), tab: z.string().optional(), q: z.string().optional(), from: zDate.optional(), to: zDate.optional(),
  by: z.enum(['car', 'container', 'make', 'month']).optional(), customerId: z.string().uuid().optional(), containerId: z.string().uuid().optional(),
});
type Col = { header: string; key: string; money?: boolean; width?: number };
const d = (x: unknown) => (x ? formatDate(String(x).slice(0, 10)) : '');

export const GET = route({ schema }, async ({ actor, input, params }) => {
  const kind = params.kind!;
  let title = '';
  let mod: Module = 'REPORTS';
  let cols: Col[] = [];
  let rows: Array<Record<string, unknown>> = [];
  switch (kind) {
    case 'orders': {
      mod = 'ORDERS';
      requirePermission(actor, 'ORDERS', 'export');
      const ids = input.ids?.split(',').filter(Boolean);
      const r = ids?.length
        ? { rows: (await prisma.order.findMany({ where: { id: { in: ids }, deletedAt: null }, include: { status: true, customer: true, container: true }, orderBy: { orderNo: 'asc' } })).map((o) => ({ ...o })) }
        : await listOrders(actor, { tab: input.tab as never, q: input.q, customerId: input.customerId, containerId: input.containerId, pageSize: 500 });
      const { redactOrder } = await import('@/services/orders.service');
      rows = r.rows.map((o) => redactOrder(actor, o as Record<string, unknown>)).map((o) => ({ ...o, purchase: d(o.purchaseDate), status: (o.status as { nameAr: string } | null)?.nameAr, customer: (o.customer as { name: string } | null)?.name, container: (o.container as { containerNo: string } | null)?.containerNo }));
      title = 'قائمة الطلبيات';
      cols = [{ header: 'الطلبية', key: 'orderNo' }, { header: 'تاريخ الشراء', key: 'purchase' }, { header: 'اللوت', key: 'lotNo' }, { header: 'VIN', key: 'vin', width: 22 }, { header: 'السنة', key: 'modelYear' },
        { header: 'الموديل', key: 'modelText' }, { header: 'الحاوية', key: 'container' }, { header: 'العميل', key: 'customer' }, { header: 'الحالة', key: 'status' }];
      if (hasField(actor, 'cost.view')) cols.push({ header: 'إجمالي التكلفة $', key: 'vTotalCost', money: true });
      if (hasField(actor, 'balance.view')) cols.push({ header: 'سعر البيع', key: 'salePrice', money: true }, { header: 'العملة', key: 'dealCurrency' }, { header: 'المدفوع', key: 'abPaid', money: true }, { header: 'المتبقي', key: 'acRemaining', money: true });
      if (hasField(actor, 'profit.view')) cols.push({ header: 'الربح $', key: 'xProfitUsd', money: true });
      break;
    }
    case 'customers': {
      mod = 'CUSTOMERS';
      requirePermission(actor, 'CUSTOMERS', 'export');
      rows = (await listCustomers(actor, { q: input.q, pageSize: 200 })).rows as never;
      title = 'العملاء';
      cols = [{ header: 'الرمز', key: 'customerCode' }, { header: 'الاسم', key: 'name' }, { header: 'الهاتف', key: 'phone1' }, { header: 'عدد السيارات', key: 'cars' }, { header: 'المبيعات $', key: 'salesUsd', money: true }, { header: 'المدفوع $', key: 'paidUsd', money: true }, { header: 'المتبقي $', key: 'remainingUsd', money: true }];
      break;
    }
    case 'payments': {
      mod = 'PAYMENTS';
      requirePermission(actor, 'PAYMENTS', 'export');
      rows = (await listPayments(actor, { from: input.from, to: input.to, customerId: input.customerId, pageSize: 200 })).rows.map((p) => ({ ...p, dt: d(p.businessDate), cust: p.customer.name }));
      title = 'المدفوعات';
      cols = [{ header: 'الإيصال', key: 'receiptNo' }, { header: 'التاريخ', key: 'dt' }, { header: 'العميل', key: 'cust' }, { header: 'النوع', key: 'kind' }, { header: 'المبلغ', key: 'amount', money: true }, { header: 'العملة', key: 'currency' }, { header: 'بالدولار', key: 'amountUsd', money: true }];
      break;
    }
    case 'expenses': {
      mod = 'EXPENSES';
      requirePermission(actor, 'EXPENSES', 'export');
      const cats = new Map((await prisma.lookupItem.findMany({ where: { listType: 'EXPENSE_CATEGORY' } })).map((c) => [c.id, c.labelAr]));
      rows = (await listExpenses(actor, { from: input.from, to: input.to, pageSize: 200 })).rows.map((e) => ({ ...e, dt: d(e.businessDate), cat: cats.get(e.categoryId) }));
      title = 'المصاريف العامة';
      cols = [{ header: 'التاريخ', key: 'dt' }, { header: 'البند', key: 'cat' }, { header: 'الوصف', key: 'description', width: 30 }, { header: 'المبلغ', key: 'amount', money: true }, { header: 'العملة', key: 'currency' }, { header: 'بالدولار', key: 'amountUsd', money: true }];
      break;
    }
    case 'fines': {
      mod = 'FINES';
      requirePermission(actor, 'FINES', 'export');
      rows = (await listFines(actor, {})).map((f) => ({ ...f, dt: d(f.businessDate), ref: f.order?.orderNo ?? f.container?.containerNo }));
      title = 'الغرامات';
      cols = [{ header: 'التاريخ', key: 'dt' }, { header: 'السيارة/الحاوية', key: 'ref' }, { header: 'على', key: 'chargedTo' }, { header: 'المبلغ', key: 'amount', money: true }, { header: 'العملة', key: 'currency' }, { header: 'الحالة', key: 'status' }];
      break;
    }
    case 'profit': {
      requirePermission(actor, 'REPORTS', 'export');
      rows = await profitReport(actor, input.by ?? 'car', input);
      title = 'تقرير الربحية';
      cols = [{ header: 'البند', key: 'key' }, { header: 'الوصف', key: 'label' }, { header: 'العدد', key: 'count' }, { header: 'المبيعات $', key: 'salesUsd', money: true }, { header: 'التكلفة $', key: 'costUsd', money: true }, { header: 'الربح $', key: 'profitUsd', money: true }];
      break;
    }
    case 'aging': {
      requirePermission(actor, 'REPORTS', 'export');
      rows = (await receivablesAging(actor, input.to)).rows.map((r) => ({ ...r, name: r.customer.name }));
      title = 'أعمار ذمم العملاء';
      cols = [{ header: 'العميل', key: 'name' }, { header: '0–30', key: 'b0', money: true }, { header: '31–60', key: 'b31', money: true }, { header: '61–90', key: 'b61', money: true }, { header: '+90', key: 'b91', money: true }, { header: 'الإجمالي $', key: 'total', money: true }];
      break;
    }
    case 'trial': {
      requirePermission(actor, 'ACCOUNTING', 'export');
      mod = 'ACCOUNTING';
      rows = (await trialBalance(prisma, input)).rows as never;
      title = 'ميزان المراجعة';
      cols = [{ header: 'الرمز', key: 'code' }, { header: 'الحساب', key: 'nameAr', width: 30 }, { header: 'مدين $', key: 'debit', money: true }, { header: 'دائن $', key: 'credit', money: true }];
      break;
    }
    case 'pl': {
      requirePermission(actor, 'REPORTS', 'export');
      const p = await incomeStatement(actor, input);
      title = 'قائمة الدخل';
      cols = [{ header: 'البند', key: 'label', width: 30 }, { header: 'بالدولار', key: 'usd', money: true }, { header: 'بالدينار', key: 'lyd', money: true }];
      rows = [
        { label: 'المبيعات', ...p.sales }, { label: 'خصومات المبيعات', ...p.discounts }, { label: 'صافي المبيعات', ...p.netSales }, { label: 'تكلفة السيارات المباعة', ...p.cogs }, { label: 'مجمل الربح', ...p.grossProfit },
        { label: 'إيرادات الغرامات', ...p.fineIncome }, { label: 'أرباح فروق العملة', ...p.fxGain }, { label: 'إيرادات أخرى', ...p.otherIncome },
        ...p.expenses.map((e) => ({ label: e.nameAr, usd: e.usd, lyd: e.lyd })), { label: 'إجمالي المصاريف', ...p.totalExpenses }, { label: 'صافي الربح', ...p.netProfit },
      ];
      break;
    }
    case 'bs': {
      requirePermission(actor, 'REPORTS', 'export');
      const b = await balanceSheet(actor, input.to);
      title = `الميزانية العمومية في ${formatDate(b.asOf)}`;
      cols = [{ header: 'القسم', key: 'section' }, { header: 'الحساب', key: 'nameAr', width: 30 }, { header: 'بالدولار', key: 'usd', money: true }];
      rows = [...b.assets.map((r) => ({ section: 'الأصول', ...r })), { section: 'إجمالي الأصول', nameAr: '', usd: b.totalAssets }, ...b.liabilities.map((r) => ({ section: 'الخصوم', ...r })), ...b.equity.map((r) => ({ section: 'حقوق الملكية', ...r })), { section: 'حقوق الملكية', nameAr: 'أرباح الفترة', usd: b.currentProfit }, { section: 'إجمالي الخصوم وحقوق الملكية', nameAr: '', usd: (Number(b.totalLiabilities) + Number(b.totalEquity)).toFixed(2) }];
      break;
    }
    case 'cashflow': {
      requirePermission(actor, 'REPORTS', 'export');
      const c = await cashFlow(actor, input);
      title = 'ملخص التدفقات النقدية';
      cols = [{ header: 'البند', key: 'labelAr', width: 34 }, { header: 'وارد $', key: 'inflow', money: true }, { header: 'صادر $', key: 'outflow', money: true }, { header: 'الصافي $', key: 'net', money: true }];
      rows = c.rows;
      break;
    }
    default:
      throw Errors.notFound('التصدير');
  }
  await audit(prisma, actor, { action: 'EXPORT', module: mod, descriptionAr: `تصدير «${title}» (${rows.length} سطر) بصيغة ${input.format.toUpperCase()}` });
  if (input.format === 'pdf') return pdfResponse(await tablePdf(title, cols.map((c) => ({ header: c.header, key: c.key, money: c.money ? 'USD' : undefined })), rows), `${kind}.pdf`);
  const sheet: SheetSpec = { name: title.slice(0, 31), title, columns: cols.map((c) => ({ header: c.header, key: c.key, width: c.width, numFmt: c.money ? MONEY_FMT : undefined })), rows };
  return fileResponse(await buildWorkbook([sheet]), `${kind}.xlsx`, XLSX_MIME);
});
