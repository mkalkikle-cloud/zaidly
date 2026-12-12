import { prisma } from '@/lib/db';
import { runAlerts, housekeeping } from '@/worker/jobs';

/**
 * Hosts without the worker container (Vercel, D-48): staff activity triggers the scheduled jobs at most
 * once per 30 minutes. The claim is a single atomic upsert, so concurrent requests run the jobs once.
 */
export async function maybeRunScheduledJobs(): Promise<boolean> {
  const claimed = await prisma.$executeRaw`
    INSERT INTO system_values (name, value, updated_at) VALUES ('jobs.lastRun', ${new Date().toISOString()}, now())
    ON CONFLICT (name) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
    WHERE system_values.updated_at < now() - interval '30 minutes'`;
  if (claimed === 0) return false;
  await runAlerts();
  await housekeeping();
  return true;
}
