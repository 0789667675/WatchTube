'use client';
import { FounderEntry } from '../../web/src/pages/admin/FounderEntry';
import { PartnerAdminPortal } from '../../web/src/pages/admin/PartnerAdminPortal';
import { ModeratorPortal } from '../../web/src/pages/admin/ModeratorPortal';
import { RequireAuth } from '../../web/src/auth/RequireAuth';
export function PrivatePortal({kind}:{kind:'founder'|'admin'|'moderator'}) {
  if (kind === 'founder') return <FounderEntry />;
  return <RequireAuth>{kind === 'admin' ? <PartnerAdminPortal /> : <ModeratorPortal />}</RequireAuth>;
}
