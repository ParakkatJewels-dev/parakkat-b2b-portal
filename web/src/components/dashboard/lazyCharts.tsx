import dynamic from 'next/dynamic';
import { Skeleton } from '../ui/Skeleton';

/*
 * The dashboard charts, downloaded only when one is about to be shown: the chart library is bigger
 * than the rest of a dashboard put together, so the figures around the charts appear without it.
 */

const TrendSkeleton = () => <Skeleton className="h-[260px] w-full rounded-2xl" />;

const DonutSkeleton = () => (
  <div className="flex flex-col items-center gap-4">
    <Skeleton className="h-36 w-36 !rounded-full" />
    <Skeleton className="h-3.5 w-full" />
    <Skeleton className="h-3.5 w-full" />
  </div>
);

export const TrendChart = dynamic(() => import('./charts').then((m) => m.TrendChart), { ssr: false, loading: TrendSkeleton });
export const Donut = dynamic(() => import('./charts').then((m) => m.Donut), { ssr: false, loading: DonutSkeleton });
export const StatusDonut = dynamic(() => import('./charts').then((m) => m.StatusDonut), { ssr: false, loading: DonutSkeleton });
