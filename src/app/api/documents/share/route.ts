import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { prisma } from '@/lib/db';
import { signDocLink, trackingUrl, whatsappLink } from '@/services/pdf/documents.service';
import { requirePermission } from '@/services/actor';
import { Errors } from '@/lib/errors';
import { audit } from '@/services/audit.service';

/** Build a WhatsApp share link (prefilled Arabic message + signed 7-day PDF link). */
export const GET = route({ schema: z.object({ kind: z.enum(['INVOICE', 'PROFORMA', 'DELIVERY_NOTE', 'RECEIPT']), id: z.string().uuid() }) }, async ({ actor, input }) => {
  if (input.kind === 'RECEIPT') {
    requirePermission(actor, 'PAYMENTS', 'print');
    const p = await prisma.payment.findUnique({ where: { id: input.id }, include: { customer: true } });
    if (!p) throw Errors.notFound('الدفعة');
    const link = signDocLink('RECEIPT', p.id);
    await audit(prisma, actor, { action: 'EXPORT', module: 'PAYMENTS', entityType: 'Payment', entityId: p.id, descriptionAr: `مشاركة إيصال ${p.receiptNo} عبر واتساب` });
    return { link, whatsapp: whatsappLink(p.customer.phone1, `مرحباً ${p.customer.name}،\nإيصال الدفعة رقم ${p.receiptNo} من فورزا كارز:\n${link}\nشكراً لتعاملكم معنا.`) };
  }
  requirePermission(actor, 'ORDERS', 'print');
  const o = await prisma.order.findUnique({ where: { id: input.id }, include: { customer: true } });
  if (!o || !o.customer) throw Errors.notFound('الطلبية');
  const link = signDocLink(input.kind, o.id);
  const name = input.kind === 'INVOICE' ? 'فاتورة' : input.kind === 'PROFORMA' ? 'الفاتورة المبدئية' : 'إذن التسليم';
  await audit(prisma, actor, { action: 'EXPORT', module: 'ORDERS', entityType: 'Order', entityId: o.id, descriptionAr: `مشاركة ${name} ${o.orderNo} عبر واتساب` });
  return { link, whatsapp: whatsappLink(o.customer.phone1, `مرحباً ${o.customer.name}،\n${name} سيارتك (VIN ${o.vin}) من فورزا كارز:\n${link}\nتتبع سيارتك: ${trackingUrl(o.trackingToken)}`) };
});
