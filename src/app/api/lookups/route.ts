import { route } from '@/lib/api';
import { formLookups } from '@/services/lookups.service';

export const GET = route({}, async () => formLookups());
