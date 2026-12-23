import { QueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../store/authStore';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      // Always treat data as stale so every navigation/mount does a background
      // refetch — the UI stays current without a manual browser refresh. Cached
      // data still renders instantly while the refetch runs.
      staleTime: 0,
      refetchOnMount: true,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
    },
  },
});

// Properties, categories and their photos rarely change, and every change made in this portal refreshes
// them at once. Keeping them for a minute makes moving between pages instant. Prices and free rooms for
// chosen dates are never kept.
for (const key of ['admin-catalog', 'browse-rooms', 'properties']) queryClient.setQueryDefaults([key], { staleTime: 60_000 });

// Someone else signing in on this tab must not see what the last person was shown, such as their prices.
useAuthStore.subscribe((now, before) => {
  if (now.user && now.user.id !== before.user?.id) queryClient.clear();
});
