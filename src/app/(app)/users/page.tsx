import { requireActorPage } from '@/lib/session';
import { listRoles, listUsers } from '@/services/users.service';
import { plain } from '@/lib/json';
import { UsersClient } from './users-client';
import { requirePermission } from '@/services/actor';

export default async function UsersPage() {
  const actor = await requireActorPage();
  requirePermission(actor, 'USERS', 'view');
  const [users, roles] = await Promise.all([listUsers(actor), listRoles(actor)]);
  return <UsersClient users={plain(users)} roles={plain(roles)} />;
}
