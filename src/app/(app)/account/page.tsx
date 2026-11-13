import { requireActorPage } from '@/lib/session';
import { listSessions } from '@/services/auth.service';
import { prisma } from '@/lib/db';
import { plain } from '@/lib/json';
import { AccountClient } from './account-client';

export default async function AccountPage() {
  const actor = await requireActorPage();
  const [sessions, user] = await Promise.all([listSessions(actor.userId), prisma.user.findUniqueOrThrow({ where: { id: actor.userId }, select: { totpEnabled: true } })]);
  return <AccountClient sessions={plain(sessions)} currentSessionId={actor.sessionId} totpEnabled={user.totpEnabled} />;
}
