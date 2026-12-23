import { monthOfTab, parseMonth, type NightStatus, type SheetRoom } from '../../lib/allocation/allocationSheet';
import { GoogleSheetsError, hasSheetKey, listTabs, readTab } from '../../lib/allocation/googleSheets';
import { MUNNAR_ROOMS, type ChartRoom } from '../../lib/inventory/munnarRateChart';
import { roomAc } from '../../lib/inventory/munnarRooms';
import type { RoomFacts, RoomUnit } from '../../lib/inventory';
import { loadRoomAdditions, withAdditions, withFacts, type RoomAdditions } from '../../lib/inventory/roomAdditions';
import { logger } from '../../lib/logger';
import { ApiError } from '../../utils/apiError';
import { getAllSettings } from '../settings/settings.service';

/** How long one reading of a month is reused. Google allows 60 reads a minute per account. */
const REUSE_MS = 60_000;

interface Reading {
  rooms: SheetRoom[];
  readAt: string;
}

export interface RoomStatus {
  /** When the oldest part of this answer was read from the sheet. */
  readAt: string;
  nights: string[];
  /** The sheet's rooms under the portal's room types. `roomTypeId` is null for a number that is in no type. */
  categories: { name: string; rooms: (RoomFacts & { key: string; code: string; roomTypeId: string | null; nights: NightStatus[] })[] }[];
}

const readings = new Map<string, { at: number; reading: Promise<unknown> }>();

async function fetchMonth(spreadsheetId: string, month: string): Promise<Reading> {
  const readAt = new Date().toISOString();
  const tab = (await listTabs(spreadsheetId)).find((title) => monthOfTab(title) === month);
  if (!tab) throw ApiError.notFound(`The allocation sheet has no tab for ${month}`);
  return { rooms: parseMonth(await readTab(spreadsheetId, tab), month), readAt };
}

/** One shared reading per key and minute. Failures are not kept, and old data is never served in their place. */
export function reuseReading<T>(key: string, read: () => Promise<T>): Promise<T> {
  const known = readings.get(key);
  if (known && Date.now() - known.at < REUSE_MS) return known.reading as Promise<T>;
  const reading = read();
  const entry = { at: Date.now(), reading };
  readings.set(key, entry);
  reading.catch(() => {
    if (readings.get(key) === entry) readings.delete(key);
  });
  return reading;
}

const readMonth = (spreadsheetId: string, month: string) => reuseReading(`${spreadsheetId}|${month}`, () => fetchMonth(spreadsheetId, month));

/** The sheet saved under Integrations. */
export async function allocationSheetId(): Promise<string> {
  const { googleSheet } = await getAllSettings();
  const spreadsheetId = /\/d\/([\w-]+)/.exec(googleSheet.url)?.[1];
  if (!spreadsheetId) throw ApiError.conflict('No Google Sheet link is saved. Add it under Integrations.');
  if (!hasSheetKey()) throw ApiError.conflict('The Google key is not set up on this server.');
  return spreadsheetId;
}

export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  logger.error('[room-status] allocation sheet could not be read', { err: (err as Error).message });
  if (err instanceof GoogleSheetsError && (err.status === 403 || err.status === 404)) {
    return ApiError.serviceUnavailable('The portal has no access to the allocation sheet. Check the link, and that the sheet is shared with the portal.');
  }
  return ApiError.serviceUnavailable('The allocation sheet could not be read. Please try again in a minute.');
}

export function nightsBetween(checkIn: string, checkOut: string): string[] {
  const nights: string[] = [];
  for (let t = Date.parse(`${checkIn}T00:00:00Z`); t < Date.parse(`${checkOut}T00:00:00Z`); t += 86_400_000) {
    nights.push(new Date(t).toISOString().slice(0, 10));
  }
  return nights;
}

/**
 * The sheet's rooms by room type. The sheet is Munnar's; other properties are never in it. Only the room number tells the type; what the sheet calls a category is
 * not looked at. A night the sheet does not cover for a room counts as marked, never as free.
 */
export function combine(months: SheetRoom[][], nights: string[], types: Pick<ChartRoom, 'id' | 'name' | 'units'>[] = MUNNAR_ROOMS, facts: RoomAdditions['facts'] = {}): RoomStatus['categories'] {
  const rooms = new Map<string, SheetRoom>();
  for (const room of months.flat()) {
    const known = rooms.get(room.key);
    if (!known) {
      rooms.set(room.key, { ...room, nights: { ...room.nights } });
      continue;
    }
    // A number written on two rows is one room, so a booking on either row takes the night.
    for (const [night, status] of Object.entries(room.nights)) {
      if ((known.nights[night] ?? 'free') === 'free') known.nights[night] = status;
    }
  }
  const take = (key: string, roomTypeId: string | null, { view, pets }: Partial<RoomUnit> = {}) => {
    const room = rooms.get(key);
    rooms.delete(key);
    // The sheet's own ac note counts, unless an admin entered something else.
    return room ? [{ ...withFacts({ ac: roomAc(key, room.code), view, pets }, facts[key]), key, code: room.code, roomTypeId, nights: nights.map((n) => room.nights[n] ?? 'marked') }] : [];
  };
  return [
    ...types.map((type) => ({ name: type.name, rooms: type.units.flatMap((unit) => take(unit.key, type.id, unit)) })),
    { name: 'Not in the room list', rooms: [...rooms.keys()].flatMap((key) => take(key, null)) },
  ].filter((category) => category.rooms.length > 0);
}

export interface FreeRoom extends RoomFacts {
  key: string;
  code: string;
}

/** Rooms of each type that the sheet shows free on every night. A type the sheet does not list is absent. */
export function freeRoomsByType(status: RoomStatus): Map<string, FreeRoom[]> {
  const free = new Map<string, FreeRoom[]>();
  for (const { roomTypeId, key, code, ac, view, pets, nights } of status.categories.flatMap((c) => c.rooms)) {
    if (!roomTypeId) continue;
    const rooms = free.get(roomTypeId) ?? [];
    if (nights.every((n) => n === 'free')) rooms.push({ key, code, ac, view, pets });
    free.set(roomTypeId, rooms);
  }
  return free;
}

/** How many rooms of each type the sheet shows free on every night. */
export function freeByType(status: RoomStatus): Map<string, number> {
  return new Map([...freeRoomsByType(status)].map(([type, rooms]) => [type, rooms.length]));
}

/**
 * Replaces the number of rooms that exist by the number free in the sheet. Full types are left out; a
 * type the sheet says nothing about, or every type when it could not be read (null), is marked unknown.
 */
export function withFreeCounts<T extends { roomTypeId: string; availableCount: number }>(rooms: T[], free: Map<string, number> | null): (T & { availabilityUnknown?: true })[] {
  return rooms.flatMap((room) => {
    const count = free?.get(room.roomTypeId);
    if (count === undefined) return [{ ...room, availabilityUnknown: true as const }];
    return count > 0 ? [{ ...room, availableCount: count }] : [];
  });
}

/** Which rooms the allocation sheet shows as free for each night of a stay. Names in the sheet are not passed on. */
export async function getRoomStatus(checkIn: string, checkOut: string): Promise<RoomStatus> {
  const spreadsheetId = await allocationSheetId();
  const nights = nightsBetween(checkIn, checkOut);
  try {
    const [read, additions] = await Promise.all([
      Promise.all([...new Set(nights.map((n) => n.slice(0, 7)))].map((m) => readMonth(spreadsheetId, m))),
      loadRoomAdditions(),
    ]);
    return {
      readAt: read.map((r) => r.readAt).sort()[0],
      nights,
      categories: combine(read.map((r) => r.rooms), nights, withAdditions(MUNNAR_ROOMS, additions), additions.facts),
    };
  } catch (err) {
    throw toApiError(err);
  }
}
