import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { zId } from '@/lib/validators';
import { createUser, listUsers } from '@/services/users.service';

export const GET = route({}, async ({ actor }) => listUsers(actor));
export const POST = route(
  { idempotent: true, schema: z.object({ username: z.string().trim().min(3).max(32), fullName: z.string().trim().min(2).max(100), email: z.string().email().optional().nullable().or(z.literal('')), password: z.string().min(1).max(128), roleId: zId }) },
  async ({ actor, input }) => createUser(actor, { ...input, email: input.email || null }),
);
