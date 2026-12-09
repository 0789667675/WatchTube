import 'server-only';
export type PortalKind = 'founder' | 'admin' | 'moderator';
// Existing owner document remains authoritative. No URL defaults or generated replacements.
export function resolvePrivatePortal(pathname: string): PortalKind | null {
  const entries = [
    ['founder', process.env.WATCHTUBE_FOUNDER_PORTAL_PATH || process.env.FOUNDER_PORTAL_PATH],
    ['admin', process.env.WATCHTUBE_ADMIN_PORTAL_PATH || process.env.ADMIN_PORTAL_PATH],
    ['moderator', process.env.WATCHTUBE_MODERATOR_PORTAL_PATH || process.env.MODERATOR_PORTAL_PATH],
  ] as const;
  for (const [kind, path] of entries) {
    if (path && /^\/[A-Za-z0-9_-]{24,128}$/.test(path) && pathname === path) return kind;
  }
  return null;
}
