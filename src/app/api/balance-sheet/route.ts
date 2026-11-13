import { route } from '@/lib/api';
import { liveBalanceSheet } from '@/services/reports.service';

export const GET = route({}, async ({ actor }) => liveBalanceSheet(actor));
