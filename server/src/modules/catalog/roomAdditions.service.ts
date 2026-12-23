import { env } from '../../config/env';
import { CHARTS, chartOf, keyIn, roomsOf } from '../../lib/inventory/charts';
import { MUNNAR_RESORT } from '../../lib/inventory/munnarRateChart';
import { ROOM_ADDITIONS_SETTING, loadRoomAdditions, type AddedRoomType, type EnteredFacts, type RoomAdditions } from '../../lib/inventory/roomAdditions';
import { logger } from '../../lib/logger';
import { ApiError } from '../../utils/apiError';
import { removeRoomUploads } from './roomPhotos.service';
import { changeStored, type Actor } from './storedSetting';

export type NewRoomType = Omit<AddedRoomType, 'id'>;
export interface NewRooms {
  roomTypeId: string;
  codes: string[];
  features: string[];
}

/** Only the rate chart can be added to; other inventory sources keep their own lists. */
export const canAddRooms = (): boolean => env.INVENTORY_PROVIDER === 'ratechart';

/** Every room type of every property: ids and room keys are unique across all of them. */
const everyType = (current: RoomAdditions) => CHARTS.flatMap((chart) => roomsOf(chart, current).map((type) => ({ chart, type })));

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function addRoomTypeTo(current: RoomAdditions, input: NewRoomType): RoomAdditions {
  const { resortId = MUNNAR_RESORT.id, ...details } = input;
  const chart = chartOf(resortId);
  const slug = input.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!slug) throw ApiError.badRequest('Use letters or numbers in the category name');
  const id = chart.typePrefix + slug;
  if (everyType(current).some((t) => t.type.id === id || (t.chart === chart && sameName(t.type.name, input.name)))) {
    throw ApiError.conflict(`There is already a category called ${input.name}`);
  }
  return { ...current, roomTypes: [...current.roomTypes, { ...details, id, ...(chart.resort !== MUNNAR_RESORT && { resortId }) }] };
}

/** Adds all the rooms or, when one is already in a category, none. */
export function addRoomsTo(current: RoomAdditions, input: NewRooms): RoomAdditions {
  let next = current;
  for (const code of input.codes) {
    const types = everyType(next);
    const chart = types.find((t) => t.type.id === input.roomTypeId)?.chart;
    if (!chart) throw ApiError.notFound('Category not found');
    const key = keyIn(chart, code);
    if (!key) throw ApiError.badRequest(`"${code}" is not a room number`);
    const owner = types.find((t) => t.type.units.some((u) => u.key === key))?.type;
    if (owner) throw ApiError.conflict(`Room ${code} is already in ${owner.name}`);
    next = { ...next, rooms: [...next.rooms, { key, code, roomTypeId: input.roomTypeId, features: input.features }] };
  }
  return next;
}

export function removeRoomTypeFrom(current: RoomAdditions, id: string): RoomAdditions {
  if (!current.roomTypes.some((t) => t.id === id)) throw ApiError.notFound('Only a category added in this portal can be removed');
  if (current.rooms.some((r) => r.roomTypeId === id)) throw ApiError.conflict('Remove the rooms in this category first');
  return { ...current, roomTypes: current.roomTypes.filter((t) => t.id !== id) };
}

export function removeRoomFrom(current: RoomAdditions, key: string): RoomAdditions {
  if (!current.rooms.some((r) => r.key === key)) throw ApiError.notFound('Only a room added in this portal can be removed');
  const { [key]: _gone, ...facts } = current.facts;
  return { ...current, rooms: current.rooms.filter((r) => r.key !== key), facts };
}

/** Saves what is given about each room; what is left out stays as it was. */
export function setFactsIn(current: RoomAdditions, rooms: (EnteredFacts & { key: string })[]): RoomAdditions {
  const known = new Set(everyType(current).flatMap((t) => t.type.units.map((u) => u.key)));
  const facts = { ...current.facts };
  for (const { key, ...entered } of rooms) {
    if (!known.has(key)) throw ApiError.notFound(`Room ${key} is not in the room list`);
    facts[key] = { ...facts[key], ...entered };
  }
  return { ...current, facts };
}

async function change(update: (current: RoomAdditions) => RoomAdditions, actor: Actor): Promise<void> {
  if (!canAddRooms()) throw ApiError.conflict('Rooms are managed in the property system, not in this portal');
  await changeStored({ key: ROOM_ADDITIONS_SETTING, event: 'ROOM_ADDITIONS_UPDATED', load: loadRoomAdditions, update, actor });
}

export const addRoomType = (input: NewRoomType, actor: Actor) => change((c) => addRoomTypeTo(c, input), actor);
export const removeRoomType = (id: string, actor: Actor) => change((c) => removeRoomTypeFrom(c, id), actor);
export const setRoomFacts = (rooms: (EnteredFacts & { key: string })[], actor: Actor) => change((c) => setFactsIn(c, rooms), actor);
export const addRooms = (input: NewRooms, actor: Actor) => change((c) => addRoomsTo(c, input), actor);

export async function removeRoom(key: string, actor: Actor): Promise<void> {
  await change((c) => removeRoomFrom(c, key), actor);
  // The room is gone already; photos left behind are no reason to say it failed.
  await removeRoomUploads(key, actor).catch((err) => logger.error('[catalog] photos of a removed room were not deleted', { key, error: String(err) }));
}
