import type { Actor } from './actor';
import type { ClientActor } from '@/ui/lib/actor-context';

export function toClientActor(a: Actor): ClientActor {
  return {
    userId: a.userId, fullName: a.fullName, username: a.username, roleNameAr: a.roleNameAr, isAdmin: a.isAdmin, isSuperAdmin: a.isSuperAdmin,
    perms: [...a.permissions], fields: [...a.fields], caps: [...a.capabilities], discountLimitUsd: a.discountLimitUsd,
  };
}
