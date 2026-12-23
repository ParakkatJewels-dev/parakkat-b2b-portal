import type { ReactNode } from 'react';
import { Skeleton, SkeletonTable } from './Skeleton';

/** Outlines of the property, room and price pages, shaped like what replaces them so nothing jumps. */

const CARD = 'overflow-hidden rounded-[24px] bg-[var(--surface)]';
const times = (n: number, item: (i: number) => ReactNode) => Array.from({ length: n }, (_, i) => item(i));

/** Says to screen readers what is loading; an empty label when something around it already does. */
export function Loading({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return label ? <div role="status" aria-label={label} className={className}>{children}</div> : <div className={className}>{children}</div>;
}

function Chips({ count = 4 }: { count?: number }) {
  return <div className="flex flex-wrap gap-2">{times(count, (i) => <Skeleton key={i} className={`h-9 !rounded-full ${i % 2 ? 'w-24' : 'w-32'}`} />)}</div>;
}

/** A title and the line under it. */
export function HeaderSkeleton() {
  return (
    <div className="mb-5 space-y-3 pt-2">
      <Skeleton className="h-8 w-64 max-w-full" />
      <Skeleton className="h-4 w-80 max-w-full" />
    </div>
  );
}

/** Cards with a photo, a name, two facts and a button. */
export function PhotoCardsSkeleton({ count = 6, label = 'Loading rooms' }: { count?: number; label?: string }) {
  return (
    <Loading label={label} className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 min-[1700px]:grid-cols-4">
      {times(count, (i) => (
        <div key={i} className={CARD}>
          <Skeleton className="h-44 !rounded-none" />
          <div className="p-5">
            <Skeleton className="h-5 w-3/5" />
            <Skeleton className="mt-3 h-4 w-2/5" />
            <Skeleton className="mt-2 h-4 w-1/3" />
            <Skeleton className="mt-6 h-5 w-1/2" />
            <Skeleton className="mt-4 h-12 !rounded-full" />
          </div>
        </div>
      ))}
    </Loading>
  );
}

/** The large cards of Property Management. */
export function PropertyCardsSkeleton() {
  return (
    <Loading label="Loading properties" className="col-span-full grid grid-cols-1 gap-4 xl:grid-cols-2">
      {times(2, (i) => (
        <div key={i} className={`w-full max-w-[600px] ${CARD}`}>
          <Skeleton className="h-56 !rounded-none sm:h-[270px]" />
          <div className="p-5 sm:p-6">
            <Skeleton className="h-7 w-3/5" />
            <Skeleton className="mt-3 h-4 w-2/5" />
            <div className="mt-5 flex gap-8"><Skeleton className="h-8 w-32" /><Skeleton className="h-8 w-28" /></div>
            <Skeleton className="mt-5 h-4 w-full" />
            <Skeleton className="mb-5 mt-2 h-4 w-4/5" />
            <Chips />
            <div className="grid gap-3 pt-6 sm:grid-cols-2"><Skeleton className="h-12 !rounded-full" /><Skeleton className="h-12 !rounded-full" /></div>
          </div>
        </div>
      ))}
    </Loading>
  );
}

/** One property: its card, then its categories. */
export function PropertySkeleton() {
  return (
    <Loading label="Loading property" className="space-y-8">
      <div className={`${CARD} lg:grid lg:grid-cols-[2fr_3fr]`}>
        <Skeleton className="h-60 !rounded-none sm:h-80 lg:h-full" />
        <div className="space-y-6 p-5 sm:p-8">
          <div className="space-y-2"><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-11/12" /><Skeleton className="h-4 w-3/5" /></div>
          <Chips />
          <div className="grid grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))] gap-3">{times(3, (i) => <Skeleton key={i} className="h-[108px] !rounded-[18px]" />)}</div>
          <div className="flex flex-wrap gap-3"><Skeleton className="h-12 w-40 !rounded-full" /><Skeleton className="h-12 w-40 !rounded-full" /></div>
        </div>
      </div>
      <PhotoCardsSkeleton label="" />
    </Loading>
  );
}

/** One category: its details, then its rooms. */
export function CategorySkeleton({ photo = true }: { photo?: boolean }) {
  return (
    <Loading label="Loading category" className="space-y-7">
      <div className={`${CARD} p-5 sm:p-7`}>
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-6">
          {photo && <Skeleton className="h-44 w-full shrink-0 !rounded-[18px] sm:h-32 sm:w-48" />}
          <div className="flex-1 space-y-3"><Skeleton className="h-7 w-64 max-w-full" /><Skeleton className="h-4 w-48" /></div>
        </div>
        <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2"><Skeleton className="h-[74px] !rounded-[16px]" /><Skeleton className="h-[74px] !rounded-[16px]" /></div>
        <div className="mt-7"><Chips count={6} /></div>
      </div>
      <PhotoCardsSkeleton label="" />
    </Loading>
  );
}

/** Season cards, then the price table. */
export function SeasonsSkeleton() {
  return (
    <Loading label="Loading prices">
      <Skeleton className="h-6 w-40" />
      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {times(3, (i) => (
          <div key={i} className={`${CARD} space-y-3 p-5`}>
            <Skeleton className="h-6 w-28" /><Skeleton className="h-4 w-4/5" /><Skeleton className="h-4 w-3/5" /><Skeleton className="h-11 !rounded-full" />
          </div>
        ))}
      </div>
      <Skeleton className="mb-4 mt-8 h-6 w-44" />
      <SkeletonTable rows={7} cols={4} />
    </Loading>
  );
}

/** Edit property: the form beside the photos and videos. */
export function EditPropertySkeleton() {
  return (
    <Loading label="Loading property" className="grid items-start gap-4 xl:grid-cols-2">
      <div className={`${CARD} space-y-5 p-5 sm:p-7`}>
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-36 !rounded-2xl" />
        <Chips count={6} />
        <div className="grid gap-4 sm:grid-cols-2"><Skeleton className="h-12 !rounded-2xl" /><Skeleton className="h-12 !rounded-2xl" /></div>
        <Skeleton className="h-12 w-40 !rounded-full" />
      </div>
      <div className={`${CARD} p-5 sm:p-7`}>
        <Skeleton className="h-6 w-44" />
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">{times(6, (i) => <Skeleton key={i} className="aspect-[4/3] !rounded-2xl" />)}</div>
      </div>
    </Loading>
  );
}

/** Categories with a chip for each room number. */
export function RoomStatusSkeleton() {
  return (
    <Loading label="Reading the sheet" className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
      {times(9, (i) => (
        <div key={i} className="rounded-2xl bg-[var(--surface)] p-4">
          <Skeleton className="h-5 w-1/2" />
          <div className="mt-3 flex flex-wrap gap-2">{times(6 + (i % 3) * 3, (n) => <Skeleton key={n} className="h-7 w-12" />)}</div>
        </div>
      ))}
    </Loading>
  );
}

/** The allocation chart stays white in the dark theme, so its own greys are used. */
export function SheetSkeleton() {
  return (
    <Loading label="Reading the sheet" className="h-full overflow-hidden">
      {times(24, (row) => (
        <div key={row} className={`flex h-8 items-center gap-3 border-b border-[#e1e1e1] px-3 ${row === 0 ? 'bg-[#f8f9fa]' : ''}`}>
          <div className="h-3 w-6 shrink-0 animate-pulse rounded bg-[#e3e5e8]" />
          <div className={`h-3 shrink-0 animate-pulse rounded bg-[#e3e5e8] ${row % 3 ? 'w-32' : 'w-40'}`} />
          {times(14, (n) => <div key={n} className={`h-3 w-20 shrink-0 rounded ${row === 0 || (row * 5 + n * 3) % 7 < 3 ? 'animate-pulse bg-[#e3e5e8]' : ''}`} />)}
        </div>
      ))}
    </Loading>
  );
}
