import type { ReactNode } from 'react';
import type { IconType } from 'react-icons';
import { PiPawPrintDuotone, PiSlidersHorizontal, PiSunHorizonDuotone } from 'react-icons/pi';
import { TbAirConditioning } from 'react-icons/tb';
import type { RoomFacts } from '../types/booking';
import { ChoiceBox, Question, TickRow } from './StaySearch';
import { countUnknown, hasWanted, NO_FILTER, type RoomFilter } from './roomFacts';
import { count, hintClass } from './stay';

const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

/**
 * Ticks for AC and pets and a list of views, with the number of rooms that have each. What is known about no room is
 * left out.
 */
export function RoomFilters({ rooms, value, className, onChange }: { rooms: RoomFacts[]; value: RoomFilter; className?: string; onChange: (value: RoomFilter) => void }) {
  const having = (filter: Partial<RoomFilter>) => rooms.filter((room) => hasWanted(room, { ...NO_FILTER, ...filter })).length;
  // A view that was chosen for another property stays in the list, so it can be seen and changed.
  const views = [...new Set([...rooms.flatMap((room) => room.view ?? []), ...(value.view ? [value.view] : [])])].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const anyAc = value.ac.length > 0 || rooms.some((room) => room.ac !== undefined);
  const anyPets = value.pets || rooms.some((room) => room.pets);
  const ticks = (title: string, Icon: IconType, rows: ReactNode) => (
    <div role="group" aria-label={title} className="px-4 py-3">
      <p className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]">
        <Icon aria-hidden className="h-5 w-5 shrink-0" />
        {title}
      </p>
      <div className="mt-2 flex flex-wrap gap-x-4">{rows}</div>
    </div>
  );
  const groups = [
    anyAc && ticks('AC or Non-AC', TbAirConditioning, [true, false].map((ac) => (
      <TickRow key={String(ac)} short label={ac ? 'AC' : 'Non-AC'} size={having({ ac: [ac] })} unit={['room', 'rooms']} checked={value.ac.includes(ac)} onChange={() => onChange({ ...value, ac: toggle(value.ac, ac) })} />
    ))),
    views.length > 0 && (
      <ChoiceBox label="Room view" icon={PiSunHorizonDuotone} value={value.view} onChange={(view) => onChange({ ...value, view })}>
        <option value="" data-note={`(${rooms.length})`}>Any view</option>
        {views.map((view) => <option key={view} value={view} data-note={`(${having({ view })})`}>{view}</option>)}
      </ChoiceBox>
    ),
    anyPets && ticks('Pets', PiPawPrintDuotone, (
      <TickRow short label="Pet accommodation" size={having({ pets: true })} unit={['room', 'rooms']} checked={value.pets} onChange={() => onChange({ ...value, pets: !value.pets })} />
    )),
  ].filter(Boolean);
  if (groups.length === 0) return null;
  const unknown = countUnknown(rooms, value);
  return (
    <Question icon={PiSlidersHorizontal} title="What should the room have?" underlined className={className}>
      {/* One box with a part for each, beside each other as far as there is room (styles/index.css). */}
      <div className="room-parts mt-4">
        <div>{groups.map((g, i) => <div key={i}>{g}</div>)}</div>
      </div>
      {unknown > 0 && <p role="status" className={`mt-2 ${hintClass}`}>{count(unknown, 'more room')} may also fit, but the details are not added yet.</p>}
    </Question>
  );
}
