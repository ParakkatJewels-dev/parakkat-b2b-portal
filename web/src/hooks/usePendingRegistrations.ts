import { useQuery } from '@tanstack/react-query';
import * as adminApi from '../api/admin.api';
import type { LifecycleState } from '../types/onboarding';
import { useAuth } from './useAuth';

/** The states that make up the Pending Registrations list: waiting for sales, for the admin, or for set-up. */
export const PENDING_STATES: LifecycleState[] = ['VERIFICATION', 'REVIEW', 'APPROVED', 'COMMERCIAL_CONFIGURATION'];

/** How many registrations still need someone's action (0 for non-admins): agencies, independent agents, or both. */
export function usePendingRegistrations(independent?: boolean): number {
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ['applications', 'PENDING-COUNT', independent ?? 'all'],
    queryFn: () => adminApi.listApplications(PENDING_STATES, 1, 1, undefined, independent),
    enabled: user?.role === 'ADMIN',
    staleTime: 30_000,
  });
  return data?.total ?? 0;
}
