'use client';

import type { ReactNode } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { HeaderSkeleton, Loading } from '../ui/PageSkeletons';
import { SkeletonForm } from '../ui/Skeleton';
import { AppShell } from './AppShell';
import { AppSkeleton } from './AppSkeleton';

/** Shown the moment a link is followed, until that page arrives. The sidebar stays usable. */
export function PageLoading({ children }: { children?: ReactNode }) {
  const { user } = useAuth();
  if (!user) return <AppSkeleton />;
  return (
    <AppShell>
      <HeaderSkeleton />
      {children ?? <Loading label="Loading page"><SkeletonForm /></Loading>}
    </AppShell>
  );
}
