import { route } from '@/lib/api';
import { z } from '@/lib/zod-ar';
import { login } from '@/services/auth.service';
import { requestMeta, setSessionCookie } from '@/lib/session';
import { prisma } from '@/lib/db';
import { Errors } from '@/lib/errors';

const schema = z.object({ username: z.string().trim().min(1).max(64), password: z.string().min(1).max(128) });

export const POST = route({ public: true, schema }, async ({ input }) => {
  const meta = await requestMeta();
  // per-IP throttle (in addition to per-account lockout)
  if (meta.ip) {
    const recent = await prisma.loginAttempt.count({ where: { ip: meta.ip, success: false, at: { gte: new Date(Date.now() - 15 * 60000) } } });
    if (recent >= 30) throw Errors.rateLimited();
  }
  const r = await login({ ...input, ...meta });
  await setSessionCookie(r.token, r.expiresAt);
  return { needs2fa: r.needs2fa, mustChangePassword: r.mustChangePassword };
});
