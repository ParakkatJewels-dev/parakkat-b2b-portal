'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './api/queryClient';
import { refreshAccessToken } from './api/httpClient';
import * as authApi from './api/auth.api';
import { hasSessionHint, useAuthStore } from './store/authStore';
import { useRealtime } from './hooks/useRealtime';
import { useThemeStore } from './store/themeStore';
import { preloadAlerts } from './lib/alerts';
import { AppSkeleton } from './components/layout/AppSkeleton';

/** Pages used without being signed in; they don't have the portal's sidebar and header. */
const PUBLIC_PAGE = /^\/(login|mfa|onboarding|share)(\/|$)/;

/**
 * On first load the access token only lives in memory, so a page refresh
 * loses it. Attempt a silent refresh using the httpOnly cookie before
 * rendering routes, so an already-logged-in user isn't bounced to /login.
 * Skipped entirely for users who haven't logged in before (no spurious 401).
 */
function useSessionBootstrap() {
  const [ready, setReady] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const setSession = useAuthStore((s) => s.setSession);

  useEffect(() => {
    async function bootstrap() {
      if (!hasSessionHint()) {
        setReady(true);
        return;
      }
      setRestoring(!PUBLIC_PAGE.test(window.location.pathname));
      try {
        const accessToken = await refreshAccessToken();
        useAuthStore.getState().setAccessToken(accessToken);
        const user = await authApi.getMe();
        setSession(accessToken, user);
      } catch {
        // No valid session — user will land on /login.
      } finally {
        setReady(true);
      }
    }
    bootstrap();
  }, [setSession]);

  return { ready, restoring };
}

function SessionGate({ children }: { children: ReactNode }) {
  const { ready, restoring } = useSessionBootstrap();
  useRealtime(); // live multi-user updates once authenticated
  // Pages render only in the browser, after the session is known: they read browser storage and
  // the signed-in user while rendering, exactly as they did as a single-page app.
  useEffect(() => {
    if (ready) preloadAlerts();
  }, [ready]);
  if (!ready) return restoring ? <AppSkeleton /> : null;
  return <>{children}</>;
}

export function AppProviders({ children }: { children: ReactNode }) {
  const theme = useThemeStore((s) => s.theme);

  useEffect(() => {
    const root = window.document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  // Lists open below their box. With too little room under a dropdown, scroll the page up first.
  useEffect(() => {
    function makeRoom(event: Event) {
      const box = event.target;
      if (!(box instanceof HTMLSelectElement) || box.multiple) return;
      const below = window.innerHeight - box.getBoundingClientRect().bottom;
      const needed = 380;
      if (below < needed) window.scrollBy({ top: needed - below });
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') makeRoom(e);
    }
    document.addEventListener('mousedown', makeRoom, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', makeRoom, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <SessionGate>{children}</SessionGate>
    </QueryClientProvider>
  );
}
