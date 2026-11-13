import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { getSettingsMap, updateSetting } from '@/services/settings.service';
import { requirePermission } from '@/services/actor';

export const GET = route({}, async ({ actor }) => {
  requirePermission(actor, 'SETTINGS', 'view');
  return getSettingsMap();
});
export const PUT = route({ schema: z.object({ key: z.string().max(60), value: z.unknown() }) }, async ({ actor, input }) => {
  await updateSetting(actor, input.key, input.value);
  return { ok: true };
});
