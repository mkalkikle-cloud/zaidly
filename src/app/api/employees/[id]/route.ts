import { route } from '@/lib/api';
import { employeeSchema } from '@/lib/schemas/money';
import { employeeStatement, saveEmployee } from '@/services/employees.service';

export const GET = route({}, async ({ actor, params }) => employeeStatement(actor, params.id!));
export const PUT = route({ schema: employeeSchema }, async ({ actor, input, params }) => saveEmployee(actor, { ...input, id: params.id! }));
