import { route } from '@/lib/api';
import { roleSchema } from '@/lib/schemas/roles';
import { deleteRole, updateRole } from '@/services/users.service';

export const PUT = route({ schema: roleSchema }, async ({ actor, input, params }) => updateRole(actor, params.id!, input));
export const DELETE = route({}, async ({ actor, params }) => {
  await deleteRole(actor, params.id!);
  return { ok: true };
});
