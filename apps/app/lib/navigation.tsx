'use client';
// Small compatibility surface over Next navigation; Next owns all routes/layouts.
import NextLink from 'next/link';
import { usePathname, useRouter, useParams as useNextParams, useSearchParams as useNextSearchParams } from 'next/navigation';
import { createContext, useContext, useCallback, useEffect, useMemo, type ReactNode, type AnchorHTMLAttributes } from 'react';

type To = string | { pathname?: string; search?: string; hash?: string };
type NavigationOptions = { replace?: boolean; state?: unknown };
export type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & { to: To; state?: unknown; replace?: boolean };
const ChildContext = createContext<ReactNode>(null);
const OutletContext = createContext<unknown>(undefined);
export const RouteChildren = ChildContext.Provider;
function href(to: To) { return typeof to === 'string' ? to : `${to.pathname ?? ''}${to.search ?? ''}${to.hash ?? ''}`; }
function saveState(target: string, state: unknown) {
  try { sessionStorage.setItem(`wt-navigation:${target}`, JSON.stringify(state ?? null)); } catch { /* optional return navigation */ }
}
export function Link({ to, state, replace, onClick, ...props }: LinkProps) {
  const target = href(to);
  return <NextLink {...props} href={target} replace={replace} onClick={event => { onClick?.(event); if (!event.defaultPrevented) saveState(target, state); }} />;
}
export function NavLink({ className, end, to, ...props }: Omit<LinkProps, 'className'> & { end?: boolean; className?: string | ((state: { isActive: boolean }) => string) }) {
  const pathname = usePathname();
  const target = href(to).split('?')[0];
  const active = pathname === target || (!end && target !== '/' && pathname.startsWith(`${target}/`));
  return <Link {...props} to={to} aria-current={active ? 'page' : undefined} className={typeof className === 'function' ? className({ isActive: active }) : className} />;
}
export function useNavigate() {
  const router = useRouter();
  return useCallback((to: To | number, options?: NavigationOptions) => {
    if (typeof to === 'number') { if (to < 0) router.back(); else if (to > 0) router.forward(); return; }
    const target = href(to);
    // Never pass script/protocol-relative URLs to the Next imperative router.
    if (!target.startsWith('/') || target.startsWith('//') || target.includes('\\')) return;
    saveState(target, options?.state);
    if (options?.replace) router.replace(target); else router.push(target);
  }, [router]);
}
export function useLocation() {
  const pathname = usePathname();
  const params = useNextSearchParams();
  const search = params.toString() ? `?${params}` : '';
  let state: unknown = null;
  if (typeof window !== 'undefined') {
    try { state = JSON.parse(sessionStorage.getItem(`wt-navigation:${pathname}${search}`) ?? 'null'); } catch { /* no prior navigation state */ }
  }
  return { pathname, search, hash: typeof window === 'undefined' ? '' : window.location.hash, state, key: pathname + search };
}
// Next passes dynamic route segments percent-encoded; React Router decodes them
// once. Match that contract so pages do not encode already-encoded values twice.
function decodeParamValue(value: string): string {
  try { return decodeURIComponent(value); } catch { return value; }
}
export function decodeRouteParams(
  params: Readonly<Record<string, string | string[] | undefined>>,
): Record<string, string | string[] | undefined> {
  return Object.fromEntries(Object.entries(params).map(([key, value]) => [
    key,
    Array.isArray(value)
      ? value.map(decodeParamValue)
      : typeof value === 'string' ? decodeParamValue(value) : value,
  ]));
}
export function useParams<T extends Record<string, string | undefined> = Record<string, string>>() {
  const params = useNextParams();
  return useMemo(() => decodeRouteParams(params ?? {}) as T, [params]);
}
export function useSearchParams(): [URLSearchParams, (next: URLSearchParams | Record<string, string> | ((previous: URLSearchParams) => URLSearchParams), options?: NavigationOptions) => void] {
  const current = useNextSearchParams();
  const pathname = usePathname();
  const navigate = useNavigate();
  const params = useMemo(() => new URLSearchParams(current.toString()), [current]);
  const setParams = useCallback((next: URLSearchParams | Record<string, string> | ((previous: URLSearchParams) => URLSearchParams), options?: NavigationOptions) => {
    const value = typeof next === 'function' ? next(new URLSearchParams(current.toString())) : new URLSearchParams(next);
    navigate(`${pathname}${value.size ? `?${value}` : ''}`, options);
  }, [current, navigate, pathname]);
  return [params, setParams];
}
export function Navigate({ to, replace, state }: { to: To } & NavigationOptions) {
  const navigate = useNavigate();
  const target = href(to);
  const stateJson = JSON.stringify(state);
  useEffect(() => { navigate(target, { replace, state: stateJson ? JSON.parse(stateJson) : undefined }); }, [navigate, target, replace, stateJson]);
  return <p role="status" className="p-6">Redirecting…</p>;
}
export function Outlet({ context }: { context?: unknown }) { return <OutletContext.Provider value={context}>{useContext(ChildContext)}</OutletContext.Provider>; }
export function useOutletContext<T>() { return useContext(OutletContext) as T; }
