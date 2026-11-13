import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zId, zVersion } from '@/lib/validators';
import { setAdminGrants, setUserActive, unlockUser, updateUser } from '@/services/users.service';
import { adminResetPassword, logoutEverywhere, disableTotp } from '@/services/auth.service';
import { ADMIN_CAPABILITIES } from '@/domain/permissions';

export const PUT = route(
  { schema: z.object({ fullName: z.string().trim().min(2).max(100), email: z.string().email().optional().nullable().or(z.literal('')), roleId: zId, version: zVersion }) },
  async ({ actor, input, params }) => updateUser(actor, params.id!, { ...input, email: input.email || null }),
);

const action = z.discriminatedUnion('op', [
  z.object({ op: z.literal('active'), active: z.boolean() }),
  z.object({ op: z.literal('reset'), tempPassword: z.string().min(1).max(128) }),
  z.object({ op: z.literal('logoutAll') }),
  z.object({ op: z.literal('unlock') }),
  z.object({ op: z.literal('disable2fa') }),
  z.object({ op: z.literal('grants'), capabilities: z.array(z.enum(ADMIN_CAPABILITIES)) }),
]);

export const POST = route({ schema: action }, async ({ actor, input, params }) => {
  const id = params.id!;
  switch (input.op) {
    case 'active': await setUserActive(actor, id, input.active); break;
    case 'reset': await adminResetPassword(actor, id, input.tempPassword); break;
    case 'logoutAll': await logoutEverywhere(actor, id); break;
    case 'unlock': await unlockUser(actor, id); break;
    case 'disable2fa': await disableTotp(actor, id); break;
    case 'grants': await setAdminGrants(actor, id, input.capabilities); break;
  }
  return { ok: true };
});
