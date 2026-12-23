import { httpClient } from '../api/httpClient';

/** A room type with the numbers of its rooms, for the search box. */
export interface RoomNumbers {
  resortId: string;
  resortName: string;
  roomTypeId: string;
  roomTypeName: string;
  rooms: { key: string; code: string }[];
}

export interface FoundRoom {
  type: RoomNumbers;
  /** Absent when the name of the category was searched. */
  room?: { key: string; code: string };
  /** The whole number was typed, not only its start. */
  exact: boolean;
}

export const roomNumbersQuery = {
  queryKey: ['room-numbers'],
  queryFn: async (): Promise<RoomNumbers[]> => (await httpClient.get('/catalog/room-numbers')).data.types,
  staleTime: 10 * 60_000,
};

/** Equal for every way of writing one number: "Room 9007" and "9007", "4" and "004", "annex-1" and "Annex 1". */
const withZeros = (text: string) => text.toUpperCase().replace(/^\s*ROOMS?(\s*(NO|NUMBER)\b\.?)?(?=[\s\d])/, '').replace(/[\s-]/g, '');
const plain = (text: string) => withZeros(text).replace(/^0+(?=\d)/, '');

/** The number people see, without an ac note. Not the key: that is unique across properties, the number is not. */
const numberOf = (room: { code: string }) => room.code.replace(/[\s-]+(non[\s-]*)?ac$/i, '');

/** Rooms whose number starts with what was typed, the exact one first, then categories with that name. */
export function findRooms(types: RoomNumbers[], typed: string): FoundRoom[] {
  const wanted = plain(typed);
  const start = withZeros(typed);
  if (!wanted) return [];
  const rooms = types
    .flatMap((type) => type.rooms.map((room) => ({ type, room, exact: plain(numberOf(room)) === wanted })))
    // Zeros in front that were typed count, so "00" is the start of 004 and not of 100.
    .filter(({ room, exact }) => exact || (start.startsWith('0') ? withZeros(numberOf(room)) : plain(numberOf(room))).startsWith(start))
    .sort((a, b) => Number(b.exact) - Number(a.exact) || a.room.code.localeCompare(b.room.code, 'en', { numeric: true }));
  const name = typed.trim().toLowerCase();
  const named = name.length < 3 ? [] : types.filter((t) => t.roomTypeName.toLowerCase().includes(name));
  return [...rooms, ...named.map((type) => ({ type, exact: false }))];
}

/** Whether somebody is most likely looking for a room: a short number, or the word "room" with one. */
export const looksLikeRoomNumber = (typed: string) => /^(\d{1,5}|[A-Z]\d{1,2})$/.test(plain(typed));

/** The page that shows the room, with its card marked. */
export function roomPath({ type, room }: FoundRoom, isAdmin: boolean): string {
  const query = new URLSearchParams({ ...(isAdmin ? {} : { property: type.resortId }), room: type.roomTypeId, ...(room && { no: room.key }) });
  return `${isAdmin ? `/admin/resorts/${encodeURIComponent(type.resortId)}` : '/properties'}?${query}`;
}

export const FOUND_ROOM = 'ring-4 ring-[var(--primary)]';

/** Brings the card of the room that was searched into view, after the new page has been moved to its top. */
export const showFoundRoom = (card: HTMLElement | null) => {
  if (card) requestAnimationFrame(() => card.scrollIntoView({ block: 'center' }));
};
