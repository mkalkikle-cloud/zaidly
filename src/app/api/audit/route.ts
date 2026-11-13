import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { exportAudit, searchAudit } from '@/services/audit-query.service';
import { buildWorkbook, fileResponse, XLSX_MIME } from '@/services/export.service';
import { formatDateTime } from '@/domain/dates';

const filter = z.object({
  userId: z.string().uuid().optional(), module: z.string().max(40).optional(), action: z.string().max(40).optional(),
  entityType: z.string().max(40).optional(), entityId: z.string().max(80).optional(), from: z.string().optional(), to: z.string().optional(),
  q: z.string().max(100).optional(), page: z.coerce.number().int().min(1).optional(), format: z.enum(['json', 'xlsx']).optional(),
});

export const GET = route({ schema: filter }, async ({ actor, input }) => {
  if (input.format === 'xlsx') {
    const items = await exportAudit(actor, input);
    const buf = await buildWorkbook([{
      name: 'سجل العمليات',
      columns: [
        { header: 'التاريخ والوقت', key: 'at', width: 20 }, { header: 'المستخدم', key: 'username' }, { header: 'الدور', key: 'roleCode' },
        { header: 'العملية', key: 'action' }, { header: 'الوحدة', key: 'module' }, { header: 'نوع السجل', key: 'entityType' },
        { header: 'المعرف', key: 'entityId', width: 38 }, { header: 'الوصف', key: 'descriptionAr', width: 60 }, { header: 'التغييرات', key: 'diff', width: 80 },
        { header: 'IP', key: 'ip' }, { header: 'الجهاز', key: 'userAgent', width: 40 },
      ],
      rows: items.map((i) => ({ ...i, at: formatDateTime(i.at) })),
    }]);
    return fileResponse(buf, 'audit-log.xlsx', XLSX_MIME);
  }
  return searchAudit(actor, input);
});
