import 'server-only';
import { resolvePortalKind, type StaffPortalKind } from '../../api/src/config/adminUrls';
export type PortalKind = StaffPortalKind;

export function resolvePrivatePortal(pathname: string): PortalKind | null {
  return resolvePortalKind(pathname);
}
