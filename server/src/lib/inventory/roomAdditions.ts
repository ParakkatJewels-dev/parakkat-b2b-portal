import { prisma } from '../prisma';
import type { RoomFacts, RoomUnit } from './inventory.types';
import { MUNNAR_RESORT, segmentFor, type ChartRoom, type TierPrices } from './munnarRateChart';

/**
 * Room types and rooms an admin added in this portal, on top of the rate chart. One SystemSetting
 * row holds them all. Nothing is written to the reservation team's sheet.
 */
export const ROOM_ADDITIONS_SETTING = 'roomAdditions';

export interface AddedRoomType {
  id: string;
  /** The property it belongs to; absent for Munnar. */
  resortId?: string;
  name: string;
  maxGuests: number;
  /** Low-season agency prices. Without them the type is not shown to agents. */
  prices?: { weekday: TierPrices; weekend: TierPrices };
}

export interface AddedRoom {
  /** The room number as rooms are matched with the sheet (keyIn in charts.ts). */
  key: string;
  code: string;
  roomTypeId: string;
  features: string[];
}

/** What an admin entered about a room. Null: the admin says it is not known. An absent one stays as the room list or the sheet has it. */
export type EnteredFacts = { [K in keyof RoomFacts]?: RoomFacts[K] | null };

export interface RoomAdditions {
  roomTypes: AddedRoomType[];
  rooms: AddedRoom[];
  /** By room key, for rooms of the chart and added ones. */
  facts: Record<string, EnteredFacts>;
}

export const noAdditions = (): RoomAdditions => ({ roomTypes: [], rooms: [], facts: {} });

/** A room with what an admin entered in place of what was known. */
export function withFacts<T extends RoomFacts>(room: T, entered: EnteredFacts | undefined): T {
  if (!entered) return room;
  return { ...room, ...Object.fromEntries(Object.entries(entered).map(([name, value]) => [name, value ?? undefined])) };
}

/** Read on every use: another server instance may have saved since. */
export async function loadRoomAdditions(db: Pick<typeof prisma, 'systemSetting'> = prisma): Promise<RoomAdditions> {
  const row = await db.systemSetting.findUnique({ where: { key: ROOM_ADDITIONS_SETTING } });
  return { ...noAdditions(), ...(row?.value as Partial<RoomAdditions> | undefined) };
}

/** The room types of a property's rate chart with the added types and rooms, and what was entered about the rooms, in place. */
export function withAdditions(chart: ChartRoom[], { roomTypes, rooms, facts }: RoomAdditions, resortId = MUNNAR_RESORT.id): ChartRoom[] {
  const grouped = chart.some((t) => t.segment);
  const added = roomTypes.filter((t) => (t.resortId ?? MUNNAR_RESORT.id) === resortId).map(
    (t): ChartRoom => ({
      id: t.id,
      name: t.name,
      segment: grouped ? segmentFor(t.maxGuests) : undefined,
      totalRooms: 0,
      adults: t.maxGuests,
      children: 0,
      maxAdults: t.maxGuests,
      units: [],
      prices: t.prices ? { OFF: t.prices } : {},
      added: true,
    }),
  );
  return [...chart, ...added].map((type) => {
    const own = rooms.filter((r) => r.roomTypeId === type.id);
    return {
      ...type,
      totalRooms: type.totalRooms + own.length,
      units: [...type.units, ...own.map(({ key, code, features }): RoomUnit => ({ key, code, features, added: true }))].map((unit) => withFacts(unit, facts[unit.key])),
    };
  });
}
