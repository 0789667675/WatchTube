// Private paths are configuration, never source-code defaults.
export function configuredPortalPath(value: unknown): string {
  return typeof value === 'string' && /^\/[A-Za-z0-9_-]{24,128}$/.test(value) ? value : '';
}
export const ADMIN_URL_CONFIG = {
  FOUNDER_PORTAL_PATH: configuredPortalPath(process.env.WATCHTUBE_FOUNDER_PORTAL_PATH || process.env.FOUNDER_PORTAL_PATH),
  ADMIN_PORTAL_PATH: configuredPortalPath(process.env.WATCHTUBE_ADMIN_PORTAL_PATH || process.env.ADMIN_PORTAL_PATH),
  MODERATOR_PORTAL_PATH: configuredPortalPath(process.env.WATCHTUBE_MODERATOR_PORTAL_PATH || process.env.MODERATOR_PORTAL_PATH),
  GENERIC_ADMIN_PATH: '/auth/login',
} as const;
