import { route } from '@/lib/api';
import { roleSchema } from '@/lib/schemas/roles';
import { createRole, listRoles } from '@/services/users.service';



export const GET = route({}, async ({ actor }) => listRoles(actor));
export const POST = route({ idempotent: true, schema: roleSchema }, async ({ actor, input }) => createRole(actor, input));
