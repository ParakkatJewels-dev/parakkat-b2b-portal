'use client';

import { useState, type ReactNode } from 'react';
import { PiBedDuotone, PiBuildingsDuotone, PiCheckCircleFill, PiMagnifyingGlassBold, PiUsersDuotone, PiUsersThreeDuotone, PiXBold } from 'react-icons/pi';
import { ALL_TYPES, groupBySegment } from '../admin/roomSegments';
import { Photo } from './Photo';
import { count } from './stay';

/* The parts of the search pop-up shared by Quick Booking (admin) and Search & Book (agents and agencies). */

/** A count with a line under its label, as in the phone search. */
export function PhoneCounter({ label, hint, value, min, max, onChange }: { label: string; hint: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const button = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--field-border)] text-[var(--ink)] disabled:opacity-30';
  return (
    <div role="group" aria-label={label} className="flex items-center justify-between gap-3 py-3">
      <span className="min-w-0">
        <span className="block text-base font-bold text-[var(--ink)]">{label}</span>
        <span className="block text-sm font-normal text-[var(--muted)]">{hint}</span>
      </span>
      <span className="flex items-center gap-3">
        <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(value - 1)} className={button}>−</button>
        <output className="min-w-5 text-center text-base tabular-nums text-[var(--ink)]">{value}</output>
        <button type="button" aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + 1)} className={button}>+</button>
      </span>
    </div>
  );
}

/** One step of the phone search: a short row with its answer, or open with its choices. */
export function Step({ label, title, summary, open, onOpen, error, children }: { label: string; title: string; summary: string; open: boolean; onOpen: () => void; /** A problem with this step, shown right under it. */ error?: string; children: ReactNode }) {
  const border = error ? 'border-[#c4262c] dark:border-[#ff9a9d]' : 'border-[var(--line)]';
  const note = error && <p role="alert" className="mt-1.5 px-2 text-sm text-[#c4262c] dark:text-[#ff9a9d]">{error}</p>;
  if (open) {
    return (
      <div>
        <section className={`rounded-[24px] border ${border} bg-[var(--surface)] px-4 pb-4 pt-5 text-[var(--ink)]`}>
          <h3 className="mb-4 text-[22px] font-bold leading-none">{title}</h3>
          {children}
        </section>
        {note}
      </div>
    );
  }
  return (
    <div>
      <button type="button" onClick={onOpen} className={`flex min-h-14 w-full items-center justify-between gap-4 rounded-[20px] border ${border} bg-[var(--surface)] px-4 text-left`}>
        <span className="shrink-0 text-base font-normal text-[var(--muted)]">{label}</span>
        <span className="truncate text-base font-bold text-[var(--ink)]">{summary}</span>
      </button>
      {note}
    </div>
  );
}

/** Shorter names for the room groups, as tabs. */
export const TYPE_TABS: Record<string, string> = { 'Family & Group Suite Configurations': 'Family & group', 'Couples & Solo Accommodations': 'Couples & solo' };
const TAB_ICON = (title: string) => (title === ALL_TYPES ? PiBedDuotone : title.startsWith('Couples') ? PiUsersDuotone : PiUsersThreeDuotone);

/** The room groups as tabs along the top of the phone search, underlined when chosen. */
export function TypeTabs({ rooms, value, onChange }: { rooms: { segment?: string }[]; value: string; onChange: (type: string) => void }) {
  const groups = groupBySegment(rooms);
  if (groups.length < 2) return null;
  const tabs = [ALL_TYPES, ...groups.map((g) => g.title)];
  const current = tabs.includes(value) ? value : ALL_TYPES;
  return (
    <div role="radiogroup" aria-label="Room type" className="flex min-w-0 flex-1 justify-center gap-4 overflow-x-auto [scrollbar-width:none]">
      {tabs.map((t) => {
        const Icon = TAB_ICON(t);
        const on = t === current;
        return (
          <button key={t} type="button" role="radio" aria-checked={on} onClick={() => onChange(t)} className={`flex shrink-0 flex-col items-center gap-1 border-b-2 pb-2 text-xs transition-colors ${on ? 'border-[var(--ink)] font-bold text-[var(--ink)]' : 'border-transparent font-normal text-[var(--muted)]'}`}>
            <Icon aria-hidden className="h-6 w-6" />
            {t === ALL_TYPES ? 'All rooms' : (TYPE_TABS[t] ?? t)}
          </button>
        );
      })}
    </div>
  );
}

const TILE_TINTS = ['bg-[#eef2f7] text-[#3b5b8a]', 'bg-[#f6efe6] text-[#a3713c]', 'bg-[#edf5ec] text-[#4f8a4a]', 'bg-[#fbeeee] text-[#c0575b]'];

/** A property in the search's list: its photo, name, place and how many room categories it has. */
export interface PickerProperty { id: string; name: string; location: string; photo?: string; categories: number }

/** The properties as a list to search and tap, like choosing a place. */
export function PropertyPicker({ properties, value, onChange }: { properties: PickerProperty[]; value: string; onChange: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = properties.filter((p) => !q || `${p.name} ${p.location}`.toLowerCase().includes(q));
  return (
    <div>
      <label className="flex h-12 items-center gap-3 rounded-2xl border border-[var(--field-border)] px-4 focus-within:border-[var(--ink)]">
        <PiMagnifyingGlassBold aria-hidden className="h-5 w-5 shrink-0 text-[var(--ink)]" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search properties" aria-label="Search properties" className="h-full min-w-0 flex-1 !border-0 !bg-transparent !p-0 text-base font-normal text-[var(--ink)] !shadow-none !outline-none !ring-0 placeholder:text-[var(--muted)]" />
      </label>
      <p className="mb-2 mt-4 text-sm font-normal text-[var(--muted)]">{properties.length > 1 ? 'Your properties' : 'Your property'}</p>
      <ul role="radiogroup" aria-label="Property" className="max-h-[320px] space-y-1 overflow-y-auto">
        {shown.map((p, i) => {
          const on = p.id === value;
          return (
            <li key={p.id}>
              <button type="button" role="radio" aria-checked={on} onClick={() => onChange(p.id)} className={`flex w-full items-center gap-3 rounded-2xl p-2 text-left transition-colors ${on ? 'bg-[var(--inner)]' : 'hover:bg-[var(--inner)]'}`}>
                {p.photo ? (
                  <Photo src={p.photo} alt="" sizes="56px" className="h-12 w-12 shrink-0 rounded-xl object-cover" />
                ) : (
                  <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${TILE_TINTS[i % TILE_TINTS.length]}`}><PiBuildingsDuotone aria-hidden className="h-5 w-5" /></span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-[var(--ink)]">{p.name}</span>
                  <span className="block truncate text-xs font-normal text-[var(--muted)]">{[p.location, count(p.categories, 'room category', 'room categories')].filter(Boolean).join(' · ')}</span>
                </span>
                {on && <PiCheckCircleFill aria-hidden className="h-5 w-5 shrink-0 text-[var(--ink)]" />}
              </button>
            </li>
          );
        })}
        {shown.length === 0 && <li className="px-2 py-4 text-sm font-normal text-[var(--muted)]">{properties.length === 0 ? 'Loading properties...' : 'No property matches.'}</li>}
      </ul>
    </div>
  );
}

/** When no room fits the search: a small picture, a title and one short line, with a way to change the search. */
export function NoRooms({ text, onChange }: { text: string; onChange?: () => void }) {
  return (
    <div className="flex min-h-[calc(100dvh-17rem)] flex-col items-center justify-center px-6 py-10 text-center">
      <div aria-hidden className="relative h-32 w-32">
        <span className="absolute inset-0 rounded-full border-2 border-dashed border-[var(--field-border)]" />
        <span className="absolute inset-4 flex items-center justify-center rounded-full bg-[var(--surface)] text-[var(--ink)]">
          <PiBedDuotone className="h-12 w-12" />
        </span>
        <span className="absolute bottom-3 right-2 flex h-9 w-9 items-center justify-center rounded-full bg-[var(--primary)] text-[var(--on-primary)] ring-4 ring-[var(--canvas)]">
          <PiXBold className="h-4 w-4" />
        </span>
      </div>
      <h3 className="mt-6 text-xl font-bold text-[var(--ink)]">No rooms available</h3>
      <p className="mt-2 max-w-xs text-sm text-[var(--muted)]">{text}</p>
      {onChange && (
        <button type="button" onClick={onChange} className="mt-6 flex min-h-11 items-center gap-2 rounded-full bg-[var(--primary)] px-6 text-sm font-bold text-[var(--on-primary)]">
          <PiMagnifyingGlassBold aria-hidden className="h-4 w-4" />
          Change search
        </button>
      )}
    </div>
  );
}
