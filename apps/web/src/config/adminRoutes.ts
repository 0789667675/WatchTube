// Legacy Vite configuration. The principal Next app replaces this module with
// its authenticated registry; private paths are never public build variables there.
function configuredPath(value: unknown): string {
  return typeof value === 'string' && /^\/[A-Za-z0-9_-]{24,128}$/.test(value) ? value : '';
}
export const ADMIN_ROUTES = {
  FOUNDER_PORTAL: configuredPath(import.meta.env?.VITE_FOUNDER_PORTAL_PATH),
  PARTNER_ADMIN_PORTAL: configuredPath(import.meta.env?.VITE_ADMIN_PORTAL_PATH),
  MODERATOR_PORTAL: configuredPath(import.meta.env?.VITE_MODERATOR_PORTAL_PATH),
  GENERIC_ADMIN: '/auth/login',
} as const;
export function setAuthenticatedPortalPath(_path: string | null): void { /* Next supplies its own registry. */ }
