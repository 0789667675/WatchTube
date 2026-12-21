'use client';
import type { ReactNode } from 'react';
import { FounderEntry } from '../../web/src/pages/admin/FounderEntry';
import { PartnerAdminPortal } from '../../web/src/pages/admin/PartnerAdminPortal';
import { ModeratorPortal } from '../../web/src/pages/admin/ModeratorPortal';
import { RequireAuth } from '../../web/src/auth/RequireAuth';
import { useAuth } from '../../web/src/auth/useAuth';

type PrivatePortalKind = 'founder' | 'admin' | 'moderator';
type PortalUser = { role: string; status: string };

export function canAccessPrivatePortal(kind: PrivatePortalKind, user: PortalUser): boolean {
  if (user.status === 'RESTRICTED' || user.status === 'SUSPENDED') return false;
  if (kind === 'founder') return user.role === 'SUPER_ADMIN';
  if (kind === 'admin') return user.role === 'ADMIN';
  return user.role === 'MODERATOR';
}

function RoleSpecificPortal({ kind, children }: { kind: Exclude<PrivatePortalKind, 'founder'>; children: ReactNode }) {
  const { state } = useAuth();
  if (state.status !== 'authenticated' || canAccessPrivatePortal(kind, state.user)) return children;

  const title = kind === 'admin' ? 'Partner Admin Access Restricted' : 'Moderator Access Restricted';
  const role = kind === 'admin' ? 'ADMIN' : 'MODERATOR';
  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas-obsidian p-6 text-text-primary">
      <section role="alert" className="w-full max-w-lg rounded-card border border-border-dark bg-surface-dark p-8 text-center shadow-2xl">
        <h1 className="text-lg font-bold">{title}</h1>
        <p className="mt-2 text-sm text-text-muted">This entry is reserved for an active {role} account.</p>
      </section>
    </main>
  );
}

export function PrivatePortal({kind}:{kind:PrivatePortalKind}) {
  if (kind === 'founder') return <FounderEntry />;
  return (
    <RequireAuth>
      <RoleSpecificPortal kind={kind}>
        {kind === 'admin' ? <PartnerAdminPortal /> : <ModeratorPortal />}
      </RoleSpecificPortal>
    </RequireAuth>
  );
}
