'use client';

/**
 * The slice of the react-router-dom API the screens use, implemented on Next.js navigation.
 *
 * Routing itself is Next.js file-based routing (web/app/**); this module only keeps the
 * screens' call sites unchanged (`<Link to>`, `useNavigate()`, `useSearchParams()` returning a
 * tuple, ...), so the move to Next.js did not have to touch every page's logic.
 */
import NextLink from 'next/link';
import {
  useParams as useNextParams,
  usePathname,
  useRouter,
  useSearchParams as useNextSearchParams,
} from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type AnchorHTMLAttributes, type ReactNode } from 'react';

type To = string;

interface NavigateOptions {
  replace?: boolean;
  state?: unknown;
}

// react-router carried `state` on the history entry. Next.js navigation has no equivalent, so it
// is kept in memory per destination path — the same lifetime it had for in-app navigation (it was
// never meant to survive a full reload). Keyed by path so the screen being left still sees its
// own state while the next one loads; react-router behaved the same way.
const navigationState = new Map<string, unknown>();

/** Forget all carried navigation state — on sign-out, so nothing outlives the session. */
export function clearNavigationState(): void {
  navigationState.clear();
  visited.length = 0;
}

// Pages opened in this tab since the app loaded, oldest first, as full URLs. Moving within one page
// (tabs, filters in the query) only updates its entry, so "back" always means the previous page.
const visited: string[] = [];
let movedThroughHistory = false;
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    movedThroughHistory = true;
  });
}

function rememberState(to: To, state: unknown): void {
  const pathname = pathOf(to);
  if (state === undefined) navigationState.delete(pathname);
  else navigationState.set(pathname, state);
}

function pathOf(to: To): string {
  return new URL(to, 'http://local').pathname;
}

/** Gets pages ready before their button is pressed, as `<Link>` does by itself. */
export function usePrefetch(paths: string[]) {
  const router = useRouter();
  const list = paths.join('\n');
  useEffect(() => {
    if (list) list.split('\n').forEach((path) => router.prefetch(path));
  }, [router, list]);
}

export function useNavigate() {
  const router = useRouter();
  return useCallback(
    (to: To | number, options: NavigateOptions = {}) => {
      if (typeof to === 'number') {
        if (to < 0) router.back();
        else router.forward();
        return;
      }
      rememberState(to, options.state);
      if (options.replace) router.replace(to);
      else router.push(to);
    },
    [router],
  );
}

/**
 * Goes to the page the user was on before this one. After a reload or a direct link there is none,
 * so it goes to `fallback`; null when there is nowhere to go.
 */
export function useBack(fallback: To | null): (() => void) | null {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [previous, setPrevious] = useState<To | null>(null);

  useEffect(() => {
    const url = pathname + search;
    const last = visited.length - 1;
    if (last >= 0 && pathOf(visited[last]) === pathname) {
      visited[last] = url;
    } else if (movedThroughHistory && last >= 1 && pathOf(visited[last - 1]) === pathname) {
      // The browser's own Back button.
      visited.pop();
      visited[last - 1] = url;
    } else {
      visited.push(url);
    }
    movedThroughHistory = false;
    setPrevious(visited[visited.length - 2] ?? null);
  }, [pathname, search]);

  const target = previous ?? fallback;
  if (!target) return null;
  return () => {
    if (previous) visited.pop();
    else visited.length = 0;
    navigate(target);
  };
}

export interface Location {
  pathname: string;
  search: string;
  hash: string;
  state: unknown;
}

export function useLocation(): Location {
  const pathname = usePathname() ?? '/';
  const params = useNextSearchParams();
  const search = params?.toString() ? `?${params.toString()}` : '';
  return { pathname, search, hash: '', state: navigationState.get(pathname) };
}

export function useParams<T extends Record<string, string | undefined> = Record<string, string | undefined>>(): T {
  const params = useNextParams() ?? {};
  const flat: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(params)) flat[key] = Array.isArray(value) ? value.join('/') : value;
  return flat as T;
}

type SearchParamsInit = URLSearchParams | Record<string, string> | string;

export function useSearchParams(): [
  URLSearchParams,
  (next: SearchParamsInit | ((prev: URLSearchParams) => SearchParamsInit), options?: NavigateOptions) => void,
] {
  const router = useRouter();
  const pathname = usePathname() ?? '/';
  const current = useNextSearchParams();
  const params = useMemo(() => new URLSearchParams(current?.toString() ?? ''), [current]);
  const setParams = useCallback(
    (next: SearchParamsInit | ((prev: URLSearchParams) => SearchParamsInit), options: NavigateOptions = {}) => {
      const value = typeof next === 'function' ? next(new URLSearchParams(params)) : next;
      const query = new URLSearchParams(value as URLSearchParams | Record<string, string> | string).toString();
      const href = query ? `${pathname}?${query}` : pathname;
      if (options.replace) router.replace(href, { scroll: false });
      else router.push(href, { scroll: false });
    },
    [params, pathname, router],
  );
  return [params, setParams];
}

type AnchorProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>;

export interface LinkProps extends AnchorProps {
  to: To;
  replace?: boolean;
  state?: unknown;
  children?: ReactNode;
}

export function Link({ to, replace, state, onClick, ...rest }: LinkProps) {
  return (
    <NextLink
      href={to}
      replace={replace}
      onClick={(event) => {
        rememberState(to, state);
        onClick?.(event);
      }}
      {...rest}
    />
  );
}

interface NavLinkRenderProps {
  isActive: boolean;
}

export interface NavLinkProps extends Omit<LinkProps, 'className' | 'children' | 'style'> {
  end?: boolean;
  className?: string | ((props: NavLinkRenderProps) => string);
  children?: ReactNode | ((props: NavLinkRenderProps) => ReactNode);
}

export function NavLink({ to, end, className, children, ...rest }: NavLinkProps) {
  const pathname = usePathname() ?? '/';
  const target = pathOf(to);
  const isActive = end || target === '/'
    ? pathname === target
    : pathname === target || pathname.startsWith(`${target.replace(/\/$/, '')}/`);
  return (
    <Link
      to={to}
      aria-current={isActive ? 'page' : undefined}
      className={typeof className === 'function' ? className({ isActive }) : className}
      {...rest}
    >
      {typeof children === 'function' ? children({ isActive }) : children}
    </Link>
  );
}

export function Navigate({ to, replace }: { to: To; replace?: boolean }) {
  const navigate = useNavigate();
  useEffect(() => {
    navigate(to, { replace });
  }, [navigate, to, replace]);
  return null;
}
