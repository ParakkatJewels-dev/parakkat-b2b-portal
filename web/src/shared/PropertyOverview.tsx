import type { ReactNode } from 'react';
import { PiBuildingsDuotone } from 'react-icons/pi';
import { groupBySegment } from '../admin/roomSegments';
import { inr } from '../components/ui/kit';
import type { PropertyMap } from '../types/booking';
import { MapLink } from './MapLink';
import { PhotoCarousel } from './PhotoCarousel';
import { count } from './stay';

interface OverviewRoom {
  segment?: string;
  totalRooms?: number;
}

/** Rooms that exist in all the given types, or null when a type does not say. */
const totalRooms = (rooms: OverviewRoom[]) => (rooms.every((r) => r.totalRooms != null) ? rooms.reduce((sum, r) => sum + r.totalRooms!, 0) : null);

/** A property at a glance: its photos, what it offers and how its rooms are divided. */
export function PropertyOverview<T extends OverviewRoom>({ name, description, noDescription, features = [], images, videos = [], map, rooms, pricesOf, note, children }: {
  name: string;
  description?: string;
  /** Shown in place of a missing description. */
  noDescription?: string;
  features?: string[];
  images: string[];
  videos?: { url: string }[];
  map?: PropertyMap;
  rooms: T[];
  pricesOf: (room: T) => number[];
  note?: string;
  /** Buttons. */
  children: ReactNode;
}) {
  const total = totalRooms(rooms);
  const groups = groupBySegment(rooms).filter((g) => g.title);
  const stats: { label: string; value: string; detail?: string }[] = [
    ...(total != null ? [{ label: 'Total rooms', value: String(total), detail: count(rooms.length, 'category', 'categories') }] : [{ label: 'Categories', value: String(rooms.length) }]),
    ...groups.map((g) => {
      const groupTotal = totalRooms(g.rooms);
      const categories = count(g.rooms.length, 'category', 'categories');
      const prices = g.rooms.flatMap(pricesOf);
      const from = prices.length > 0 ? `from ${inr(Math.min(...prices))}` : undefined;
      return { label: g.title, value: groupTotal != null ? count(groupTotal, 'room') : categories, detail: [groupTotal != null && categories, from].filter(Boolean).join(', ') };
    }),
  ];
  return (
    <section aria-label="Property" className="overflow-hidden rounded-[24px] bg-[var(--surface)] text-[var(--ink)] lg:grid lg:grid-cols-[2fr_3fr]">
      <div className="relative flex h-60 items-center justify-center bg-[var(--line)] text-[var(--muted)] sm:h-80 lg:h-auto lg:min-h-[320px]">
        {images.length + videos.length > 0 ? <PhotoCarousel images={images} videos={videos.map((v) => v.url)} alt={name} sizes="(min-width: 1024px) 45vw, 95vw" /> : <PiBuildingsDuotone aria-hidden className="h-14 w-14" />}
      </div>
      <div className="flex flex-col justify-center gap-7 p-5 sm:p-8">
        {map && <MapLink map={map} />}
        {(description || noDescription || features.length > 0) && (
          <div>
            {description ? (
              <p className="max-w-[70ch] whitespace-pre-line text-base leading-relaxed">{description}</p>
            ) : (
              noDescription && <p className="text-base text-[var(--muted)]">{noDescription}</p>
            )}
            {features.length > 0 && (
              <ul aria-label="Features" className="mt-4 flex flex-wrap gap-2">
                {features.map((f) => (
                  <li key={f} className="rounded-full bg-[var(--inner)] px-4 py-2 text-sm">{f}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        <dl className="grid gap-3 border-b border-[var(--field-border)] pb-7 grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))]">
          {stats.map((s, i) => (
            // The total stands out most; its colour is the same in the dark theme, so its text is too.
            <div key={s.label} className={`rounded-[18px] p-4 ${i === 0 ? 'bg-[var(--accent-fill)] text-[var(--on-accent)]' : 'bg-[var(--inner)] text-[var(--ink)]'}`}>
              <dt className="text-base font-bold leading-snug">{s.label}</dt>
              <dd className="mt-2 text-3xl font-bold leading-tight tabular-nums">{s.value}</dd>
              {s.detail && <dd className="mt-1 text-sm font-semibold">{s.detail}</dd>}
            </div>
          ))}
        </dl>
        {note && <p className="text-sm text-[var(--muted)]">{note}</p>}
        <div className="flex flex-wrap gap-3">{children}</div>
      </div>
    </section>
  );
}
