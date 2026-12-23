import type { IconType } from 'react-icons';
import { PiBedDuotone, PiHeartDuotone, PiSquaresFourDuotone, PiUsersThreeDuotone } from 'react-icons/pi';
import { ALL_TYPES, groupBySegment } from '../admin/roomSegments';
import { ChoiceBox } from './StaySearch';

const ICONS: Record<string, IconType> = { 'Family & Group Suite Configurations': PiUsersThreeDuotone, 'Couples & Solo Accommodations': PiHeartDuotone };

/** The same choice as a box in a search form. Nothing when the rooms are not in groups. */
export function RoomTypeBox<T extends { segment?: string }>({ rooms, value, onChange }: { rooms: T[]; value: string; onChange: (type: string) => void }) {
  const groups = groupBySegment(rooms);
  if (groups.length < 2) return null;
  return (
    <ChoiceBox label="Room type" value={groups.some((g) => g.title === value) ? value : ALL_TYPES} onChange={onChange}>
      <option value={ALL_TYPES}>All room types</option>
      {groups.map((g) => <option key={g.title} value={g.title}>{g.title}</option>)}
    </ChoiceBox>
  );
}

/** Buttons that show all categories or only one group of them. Nothing when the rooms are not in groups. */
export function RoomTypeFilter<T extends { segment?: string }>({ rooms, value, onChange, onPage }: {
  rooms: T[];
  /** ALL_TYPES or a group's title. */
  value: string;
  onChange: (type: string) => void;
  /** On the page itself, not inside a card. */
  onPage?: boolean;
}) {
  const groups = groupBySegment(rooms);
  if (groups.length < 2) return null;
  const choices = [{ type: ALL_TYPES, label: 'All categories', size: rooms.length }, ...groups.map((g) => ({ type: g.title, label: g.title, size: g.rooms.length }))];
  const picked = groups.some((g) => g.title === value) ? value : ALL_TYPES;
  return (
    <div role="group" aria-label="Room type" className="flex flex-wrap gap-2">
      {choices.map(({ type, label, size }) => {
        const Icon = type === ALL_TYPES ? PiSquaresFourDuotone : ICONS[type] ?? PiBedDuotone;
        const on = type === picked;
        return (
          <button
            key={type}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(type)}
            className={`flex min-h-11 items-center gap-2 rounded-full px-5 py-2 text-left text-sm font-bold transition-colors ${
              on ? 'bg-[var(--primary)] text-[var(--on-primary)]' : `${onPage ? 'bg-[var(--surface)]' : 'bg-[var(--inner)]'} text-[var(--ink)] hover:bg-[var(--line)]`
            }`}
          >
            <Icon aria-hidden className="h-5 w-5 shrink-0" />
            {label}
            <span className="text-sm font-normal tabular-nums">
              {size}
              <span className="sr-only"> {size === 1 ? 'category' : 'categories'}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
