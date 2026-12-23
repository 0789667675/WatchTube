// Authorized paths are fetched after authentication; never embedded in public bundles.
let authorizedPath: string | null = null;
export function setAuthenticatedPortalPath(path: string | null) {
  authorizedPath = path && /^\/[A-Za-z0-9_-]{24,128}$/.test(path) ? path : null;
}
const currentPortal = () => authorizedPath ?? (typeof window !== 'undefined' && /^\/[A-Za-z0-9_-]{24,128}$/.test(window.location.pathname) ? window.location.pathname : '/studio/settings/account');
export const ADMIN_ROUTES = {
  get FOUNDER_PORTAL() { return currentPortal(); },
  get PARTNER_ADMIN_PORTAL() { return currentPortal(); },
  get MODERATOR_PORTAL() { return currentPortal(); },
};
