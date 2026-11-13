import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zDate, zPositiveMoney, zRate } from '@/lib/validators';
import { createEmployeeTx } from '@/services/employees.service';

export const POST = route({ idempotent: true, schema: z.object({ employeeId: z.string().uuid(), kind: z.enum(['ADVANCE', 'DEDUCTION', 'BONUS', 'ADVANCE_RECOVERY', 'SALARY_PAYMENT']), businessDate: zDate, amount: zPositiveMoney, currency: z.enum(['USD', 'LYD']), exchangeRate: zRate.optional().nullable(), cashAccountId: z.string().uuid().optional().nullable(), note: z.string().max(300).optional().nullable() }) },
  async ({ actor, input }) => createEmployeeTx(actor, input));
