import { route } from '@/lib/api';
import { employeeSchema } from '@/lib/schemas/money';
import { saveEmployee } from '@/services/employees.service';

export const POST = route({ idempotent: true, schema: employeeSchema }, async ({ actor, input }) => saveEmployee(actor, input));
