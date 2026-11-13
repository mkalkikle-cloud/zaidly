'use client';
import { createContext, useContext } from 'react';

export interface ClientActor {
  userId: string;
  fullName: string;
  username: string;
  roleNameAr: string;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  perms: string[];
  fields: string[];
  caps: string[];
  discountLimitUsd: string;
}

const Ctx = createContext<ClientActor | null>(null);
export function ActorProvider({ actor, children }: { actor: ClientActor; children: React.ReactNode }) {
  return <Ctx.Provider value={actor}>{children}</Ctx.Provider>;
}
export function useActor() {
  const a = useContext(Ctx);
  if (!a) throw new Error('ActorProvider missing');
  return {
    ...a,
    can: (module: string, action: string) => a.perms.includes(`${module}:${action}`),
    field: (k: string) => a.fields.includes(k),
    cap: (c: string) => a.caps.includes(c),
  };
}
