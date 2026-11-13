import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zDate } from '@/lib/validators';
import { expenseSchema } from '@/lib/schemas/money';
import { createExpense, listExpenses } from '@/services/expenses.service';

export const GET = route({ schema: z.object({ from: zDate.optional(), to: zDate.optional(), categoryId: z.string().uuid().optional(), q: z.string().max(60).optional(), page: z.coerce.number().optional() }) },
  async ({ actor, input }) => listExpenses(actor, input));
export const POST = route({ idempotent: true, schema: expenseSchema }, async ({ actor, input }) => createExpense(actor, input));
