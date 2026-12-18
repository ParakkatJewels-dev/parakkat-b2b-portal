import { Skeleton, SkeletonStats, SkeletonTable } from '../ui/Skeleton';

/** The outline of a signed-in page (sidebar, header, content), shown until the page itself is ready. */
export function AppSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="portal flex min-h-screen">
      <aside className="fixed bottom-3 left-3 top-3 hidden w-[264px] flex-col gap-4 rounded-[28px] bg-[var(--surface)] p-6 lg:flex">
        <Skeleton className="mb-4 h-10 w-40" />
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-6 w-full" />
        ))}
      </aside>
      <div className="min-w-0 flex-1 space-y-5 px-3 py-4 sm:px-4 lg:ml-[276px] lg:px-6">
        <Skeleton className="ml-auto h-10 w-56 !rounded-full" />
        <Skeleton className="h-8 w-60" />
        <SkeletonStats count={4} />
        <SkeletonTable rows={6} cols={5} />
      </div>
    </div>
  );
}
