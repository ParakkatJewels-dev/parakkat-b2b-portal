import type { RoomFacts } from '../types/booking';

/** What a guest wants in a room. Empty, or false, means it does not matter. */
export interface RoomFilter {
  ac: boolean[];
  view: string;
  pets: boolean;
}
export const NO_FILTER: RoomFilter = { ac: [], view: '', pets: false };

export const isFiltering = ({ ac, view, pets }: RoomFilter): boolean => ac.length > 0 || view !== '' || pets;

/** Whether a room is known to have everything that is ticked. A room where something ticked is not known does not count. */
export const hasWanted = (room: RoomFacts, { ac, view, pets }: RoomFilter): boolean =>
  (ac.length === 0 || (room.ac !== undefined && ac.includes(room.ac))) && (view === '' || room.view === view) && (!pets || room.pets === true);

/** Whether one of the rooms has everything that is ticked; always true when nothing is. */
export const anyWanted = (rooms: RoomFacts[] | undefined, filter: RoomFilter): boolean => !isFiltering(filter) || (rooms ?? []).some((room) => hasWanted(room, filter));

/** Rooms that are left out only because something ticked is not known about them. */
export const countUnknown = (rooms: RoomFacts[], { ac, view, pets }: RoomFilter): number =>
  rooms.filter((room) => {
    const unknown = { ac: ac.length > 0 && room.ac === undefined, view: view !== '' && room.view === undefined, pets: pets && room.pets === undefined };
    return (unknown.ac || unknown.view || unknown.pets) && hasWanted(room, { ac: unknown.ac ? [] : ac, view: unknown.view ? '' : view, pets: pets && !unknown.pets });
  }).length;

/** The filter as it is written in a link. */
export const filterToLink = ({ ac, view, pets }: RoomFilter): Record<string, string> => ({
  ...(ac.length > 0 && { ac: ac.map((on) => (on ? 'yes' : 'no')).join(',') }),
  ...(view && { roomView: view }),
  ...(pets && { pets: 'yes' }),
});

export const filterInLink = (params: URLSearchParams): RoomFilter => ({
  ac: (params.get('ac') ?? '').split(',').flatMap((v) => (v === 'yes' ? [true] : v === 'no' ? [false] : [])),
  view: params.get('roomView') ?? '',
  pets: params.get('pets') === 'yes',
});

/** e.g. "AC, Valley view, pets allowed" */
export const filterText = ({ ac, view, pets }: RoomFilter): string =>
  [ac.map((on) => (on ? 'AC' : 'Non-AC')).join(' or '), view, pets ? 'pets allowed' : ''].filter(Boolean).join(', ');
