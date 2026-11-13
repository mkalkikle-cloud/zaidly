import { route } from '@/lib/api';
import { expenseSchema } from '@/lib/schemas/money';
import { updateExpense } from '@/services/expenses.service';

export const PUT = route({ schema: expenseSchema }, async ({ actor, input, params }) => updateExpense(actor, params.id!, input));
