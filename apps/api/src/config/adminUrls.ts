// Private paths are configuration, never source-code defaults.
export type StaffPortalKind = 'founder' | 'admin' | 'moderator';

export type PortalPathEnvironment = Record<string, string | undefined>;

export function configuredPortalPath(value: unknown): string {
  return typeof value === 'string' && /^\/[A-Za-z0-9_-]{24,128}$/.test(value) ? value : '';
}

function configuredValue(primary: unknown, legacy: unknown): string {
  return configuredPortalPath(primary) || configuredPortalPath(legacy);
}

export function getAdminUrlConfig(env: PortalPathEnvironment = process.env) {
  const paths: Record<StaffPortalKind, string> = {
    founder: configuredValue(env.WATCHTUBE_FOUNDER_PORTAL_PATH, env.FOUNDER_PORTAL_PATH),
    admin: configuredValue(env.WATCHTUBE_ADMIN_PORTAL_PATH, env.ADMIN_PORTAL_PATH),
    moderator: configuredValue(env.WATCHTUBE_MODERATOR_PORTAL_PATH, env.MODERATOR_PORTAL_PATH),
  };
  const pathCounts = new Map<string, number>();
  for (const path of Object.values(paths)) {
    if (path) pathCounts.set(path, (pathCounts.get(path) ?? 0) + 1);
  }
  for (const kind of Object.keys(paths) as StaffPortalKind[]) {
    if (paths[kind] && pathCounts.get(paths[kind]) !== 1) paths[kind] = '';
  }
  return {
    FOUNDER_PORTAL_PATH: paths.founder,
    ADMIN_PORTAL_PATH: paths.admin,
    MODERATOR_PORTAL_PATH: paths.moderator,
    GENERIC_ADMIN_PATH: '/auth/login',
  } as const;
}

export function getConfiguredPortalPathForRole(role: string | undefined, env: PortalPathEnvironment = process.env): string | null {
  const config = getAdminUrlConfig(env);
  if (role === 'SUPER_ADMIN') return config.FOUNDER_PORTAL_PATH || null;
  if (role === 'ADMIN') return config.ADMIN_PORTAL_PATH || null;
  if (role === 'MODERATOR') return config.MODERATOR_PORTAL_PATH || null;
  return null;
}

export function resolvePortalKind(pathname: string, env: PortalPathEnvironment = process.env): StaffPortalKind | null {
  const config = getAdminUrlConfig(env);
  const entries: Array<[StaffPortalKind, string]> = [
    ['founder', config.FOUNDER_PORTAL_PATH],
    ['admin', config.ADMIN_PORTAL_PATH],
    ['moderator', config.MODERATOR_PORTAL_PATH],
  ];
  return entries.find(([, path]) => path && pathname === path)?.[0] ?? null;
}

export const ADMIN_URL_CONFIG = {
  ...getAdminUrlConfig(),
} as const;
