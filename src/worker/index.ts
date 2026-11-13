/**
 * Background worker (separate container): scheduled backups at the configured time (Africa/Tripoli),
 * alerts every 30 minutes, housekeeping hourly. Re-reads the backup schedule every 10 minutes.
 */
import cron, { type ScheduledTask } from 'node-cron';
import { createBackup } from '@/services/backup.service';
import { getSetting } from '@/services/settings.service';
import { runAlerts, housekeeping, SYSTEM_ACTOR } from './jobs';

let backupTask: ScheduledTask | null = null;
let currentCron = '';

async function scheduleBackups() {
  const s = await getSetting<{ cron: string }>('backup.schedule');
  if (s.cron === currentCron && backupTask) return;
  backupTask?.stop();
  currentCron = s.cron;
  backupTask = cron.schedule(s.cron, () => {
    createBackup(SYSTEM_ACTOR, 'SCHEDULED').then(() => console.info('[worker] scheduled backup done')).catch((e) => console.error('[worker] backup failed', e));
  }, { timezone: 'Africa/Tripoli' });
  console.info(`[worker] backups scheduled: "${s.cron}" Africa/Tripoli`);
}

async function main() {
  console.info('[worker] starting');
  await scheduleBackups();
  cron.schedule('*/10 * * * *', () => { scheduleBackups().catch((e) => console.error(e)); });
  cron.schedule('*/30 * * * *', () => { runAlerts().then((r) => console.info('[worker] alerts', r)).catch((e) => console.error('[worker] alerts failed', e)); }, { timezone: 'Africa/Tripoli' });
  cron.schedule('17 * * * *', () => { housekeeping().catch((e) => console.error(e)); });
  runAlerts().catch((e) => console.error(e));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
