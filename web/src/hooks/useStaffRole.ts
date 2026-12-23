import { useQuery } from '@tanstack/react-query';
import * as authApi from '../api/auth.api';
import { useAuth } from './useAuth';

/** The sales role of the signed-in admin, or null for a full admin (and everyone else). */
export function useStaffRole(): 'SALES_MANAGER' | 'SALES_EXECUTIVE' | null {
  const { user } = useAuth();
  // Same query as the side menu, so it is read once and shared.
  const { data: profile } = useQuery({
    queryKey: ['me', user?.id],
    queryFn: authApi.getMe,
    enabled: user?.role === 'ADMIN' && user.staffRole === undefined,
    staleTime: 5 * 60_000,
  });
  return user?.staffRole ?? profile?.staffRole ?? null;
}
