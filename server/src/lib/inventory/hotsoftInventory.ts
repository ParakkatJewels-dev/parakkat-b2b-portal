import { z } from 'zod';
import { ApiError } from '../../utils/apiError';
import { logger } from '../logger';
import { TtlCache } from './cache';
import type {
  AvailabilityQuery,
  CreateReservationResult,
  InventoryClient,
  RatesQuery,
  Resort,
  RoomTypeAvailability,
  RoomTypeRates,
} from './inventory.types';

/**
 * HotSoft properties, room types and live availability (API guides: GetProperty / GetRoomTypes /
 * GetLiveAvailability).
 *
 * The API is READ-ONLY. Room counts are live per stay, but tariffs are undated and there are no
 * restrictions, no location and no reservation endpoint. So this client lists and prices rooms,
 * and reports itself unhealthy for booking: the booking flow then blocks instead of
 * confirming a stay HotSoft never hears about.
 */

// HotSoft sends codes as numbers or strings, depending on the endpoint.
const code = z.union([z.string(), z.number()]).transform((v) => String(v).trim()).pipe(z.string().min(1));
const count = z.coerce.number().nonnegative().catch(0);

const propertySchema = z.object({ PropertyCode: code, PropertyName: z.string() });

const rateSchema = z.object({
  SerialNo: count,
  SingleRate: count,
  DoubleRate: count,
  ExtraBed: count,
  Child: count,
  ExtraBedChild: count,
  Infant: count,
});

const roomTypeSchema = z.object({
  PropertyCode: code,
  RoomTypeCode: code,
  RoomTypeName: z.string(),
  Facility: z.string().nullish(),
  MaxLimit: count,
  MaxChildPax: count,
  MaxExtraBed: count,
  MaxInfant: count,
  TotalRooms: count,
  Rates: z.array(rateSchema).nullish(),
});

type HotsoftRoomType = z.infer<typeof roomTypeSchema>;

// "RoomAailability" is HotSoft's own spelling. Anything but a number is an error: reading a missing
// count as 0 would show every room as sold out.
const roomsFree = z.union([z.number(), z.string().regex(/^-?\d+$/)]).transform((v) => Math.max(0, Math.floor(Number(v))));
const availabilitySchema = z.object({
  Hotsoft: z.object({
    availability: z.object({ RoomAailability: roomsFree }).optional(),
    Response: z.object({ ResponseId: z.coerce.number(), ResponseMsg: z.string().nullish() }),
  }),
});

export interface HotsoftConfig {
  baseUrl: string;
  apiKey: string;
  timeoutMs: number;
  /** How long a listing is reused before HotSoft is asked again. */
  cacheTtlMs: number;
}

/** The tariff slab used for pricing: the first by serial number that has a double rate. */
function primaryRate(room: HotsoftRoomType) {
  return [...(room.Rates ?? [])].sort((a, b) => a.SerialNo - b.SerialNo).find((r) => r.DoubleRate > 0);
}

/**
 * Every room type is listed, even when incomplete. One with no tariff has a base rate of 0 and
 * one with no guest limit has maxOccupancy 0; neither can be priced or found by a dated search.
 */
function toRoom(room: HotsoftRoomType): RoomTypeAvailability {
  const rate = primaryRate(room);
  return {
    roomTypeId: room.RoomTypeCode,
    roomTypeName: room.RoomTypeName.trim(),
    // Total rooms of this type, until a stay's dates are known (see liveCount).
    availableCount: room.TotalRooms,
    maxOccupancy: room.MaxLimit,
    baseRatePerNight: rate?.DoubleRate ?? 0,
    occupancy: {
      baseOccupancy: Math.min(2, room.MaxLimit),
      maxAdults: room.MaxLimit,
      maxChildren: room.MaxChildPax,
      maxOccupancy: room.MaxLimit,
      singleRate: rate && rate.SingleRate > 0 ? rate.SingleRate : undefined,
      extraAdultCharge: rate?.ExtraBed ?? 0,
      childCharge: rate?.Child ?? 0,
      extraBedCharge: rate?.ExtraBed ?? 0,
    },
    sourceDetails: {
      facility: room.Facility?.trim() ?? '',
      totalRooms: room.TotalRooms,
      maxGuests: room.MaxLimit,
      maxChildren: room.MaxChildPax,
      maxExtraBeds: room.MaxExtraBed,
      maxInfants: room.MaxInfant,
      rates: (room.Rates ?? []).map((r) => ({
        serialNo: r.SerialNo,
        single: r.SingleRate,
        double: r.DoubleRate,
        extraBed: r.ExtraBed,
        child: r.Child,
        extraBedChild: r.ExtraBedChild,
        infant: r.Infant,
      })),
    },
  };
}

function nightsBetween(checkIn: string, checkOut: string): string[] {
  const out: string[] = [];
  const end = new Date(`${checkOut}T00:00:00Z`);
  for (const d = new Date(`${checkIn}T00:00:00Z`); d < end; d.setUTCDate(d.getUTCDate() + 1)) {
    out.push(d.toISOString().slice(0, 10));
  }
  return out.length ? out : [checkIn];
}

/** "2026-12-18" → "18/12/2026", the only format HotSoft accepts. */
const hotsoftDate = (ymd: string) => ymd.split('-').reverse().join('/');

/** HotSoft has one undated tariff, so every night carries the same room-only (EP) rate. */
function withDates(room: RoomTypeAvailability, checkIn: string, checkOut: string): RoomTypeAvailability {
  return {
    ...room,
    ratePlans: [{ plan: 'EP', dailyRates: nightsBetween(checkIn, checkOut).map((date) => ({ date, rate: room.baseRatePerNight })) }],
    restrictions: { minNights: 1, closedToArrival: false, closedToDeparture: false, stopSell: false },
  };
}

export class HotsoftInventoryClient implements InventoryClient {
  private readonly properties: TtlCache<Promise<z.infer<typeof propertySchema>[]>>;
  private readonly roomTypes: TtlCache<Promise<HotsoftRoomType[]>>;

  constructor(private readonly config: HotsoftConfig) {
    this.properties = new TtlCache(config.cacheTtlMs);
    this.roomTypes = new TtlCache(config.cacheTtlMs);
  }

  private async fetchList<T>(path: string, item: z.ZodType<T, z.ZodTypeDef, unknown>): Promise<T[]> {
    return this.request(path, {}, (res, raw) => {
      const body = raw as { success?: boolean; message?: string; data?: unknown } | null;
      if (!res.ok || !body?.success) {
        throw new Error(`HTTP ${res.status}: ${body?.message ?? 'unexpected response'}`);
      }
      return z.array(item).parse(body.data ?? []);
    });
  }

  /**
   * Rooms of one type free for the whole stay, straight from HotSoft (never cached here). Any problem
   * fails the search: guessing could sell a room that is taken, or hide one that is free.
   */
  private async liveCount(resortId: string, roomTypeId: string, checkIn: string, checkOut: string): Promise<number> {
    const query = { HotelId: resortId, RoomType: roomTypeId, DtFrom: hotsoftDate(checkIn), DtTo: hotsoftDate(checkOut), AvailType: '4' };
    return this.request(
      'GetLiveAvailabilityapi.aspx/api/getLiveAvailability',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Unlike the other two endpoints, this one reads the key from the body.
        body: JSON.stringify({ Hotsoft: { Login: { AppKey: this.config.apiKey }, HOTEL_DET: query } }),
      },
      (res, raw) => {
        const parsed = availabilitySchema.safeParse(raw);
        // Failures such as a rejected key come back as HTTP 200 with ResponseId -1.
        const reply = parsed.success ? parsed.data.Hotsoft : null;
        if (!res.ok || reply?.Response.ResponseId !== 0 || !reply.availability) {
          throw new Error(`HTTP ${res.status}: ${reply?.Response.ResponseMsg ?? 'unexpected response'}`);
        }
        return reply.availability.RoomAailability;
      },
    );
  }

  private async request<T>(path: string, init: RequestInit, read: (res: Response, body: unknown) => T): Promise<T> {
    const url = `${this.config.baseUrl.replace(/\/+$/, '')}/${path}`;
    try {
      // The key goes in a header, never the query string, so it stays out of access logs.
      const res = await fetch(url, {
        ...init,
        headers: { 'X-API-Key': this.config.apiKey, Accept: 'application/json', ...init.headers },
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
      return read(res, await res.json().catch(() => null));
    } catch (err) {
      logger.error('[hotsoft] request failed', { path, error: err instanceof Error ? err.message : String(err) });
      throw ApiError.serviceUnavailable('The property system is unavailable. Please try again shortly.');
    }
  }

  /** Shares one request between concurrent callers; a failure is not cached. */
  private cached<T>(cache: TtlCache<Promise<T>>, load: () => Promise<T>): Promise<T> {
    let pending = cache.get('all');
    if (!pending) {
      pending = load().catch((err) => {
        cache.clear();
        throw err;
      });
      cache.set('all', pending);
    }
    return pending;
  }

  private async roomsOf(resortId: string): Promise<RoomTypeAvailability[]> {
    const all = await this.cached(this.roomTypes, () => this.fetchList('GetRoomTypes.aspx/api/getroomtypes', roomTypeSchema));
    return all.filter((raw) => raw.PropertyCode === resortId).map(toRoom);
  }

  /** Always false: there is no reservation API, so bookings must stay blocked. */
  async healthCheck(): Promise<boolean> {
    return false;
  }

  async listResorts(): Promise<Resort[]> {
    const list = await this.cached(this.properties, () => this.fetchList('GetProperty.aspx/api/getproperty', propertySchema));
    return list.map((p) => ({ id: p.PropertyCode, name: p.PropertyName.trim(), location: '' }));
  }

  async listRoomTypes(resortId: string): Promise<RoomTypeAvailability[]> {
    return this.roomsOf(resortId);
  }

  async searchAvailability(query: AvailabilityQuery): Promise<RoomTypeAvailability[]> {
    if (query.stayType === 'DAY_USE') return []; // HotSoft has no day-use tariff
    const guests = query.adults != null ? query.adults + (query.children ?? 0) : query.guests;
    const suitable = (await this.roomsOf(query.resortId)).filter((r) => r.baseRatePerNight > 0 && r.maxOccupancy >= guests);
    const dated = await Promise.all(
      suitable.map(async (r) => ({
        ...withDates(r, query.checkIn, query.checkOut),
        availableCount: await this.liveCount(query.resortId, r.roomTypeId, query.checkIn, query.checkOut),
      })),
    );
    return dated.filter((r) => r.availableCount > 0);
  }

  async getRoomType(resortId: string, roomTypeId: string, stay?: { checkIn: string; checkOut: string }): Promise<RoomTypeAvailability | null> {
    // A room with no tariff must never be priced as free.
    const room = (await this.roomsOf(resortId)).find((r) => r.roomTypeId === roomTypeId && r.baseRatePerNight > 0);
    if (!room) return null;
    return stay ? { ...room, availableCount: await this.liveCount(resortId, roomTypeId, stay.checkIn, stay.checkOut) } : room;
  }

  async getRoomTypeRates(query: RatesQuery): Promise<RoomTypeRates | null> {
    const room = await this.getRoomType(query.resortId, query.roomTypeId);
    if (!room) return null;
    const dated = withDates(room, query.checkIn, query.stayType === 'DAY_USE' ? query.checkIn : query.checkOut);
    return {
      roomTypeId: dated.roomTypeId,
      roomTypeName: dated.roomTypeName,
      occupancy: dated.occupancy!,
      ratePlans: dated.ratePlans!,
      restrictions: dated.restrictions!,
    };
  }

  async createReservation(): Promise<CreateReservationResult> {
    throw ApiError.serviceUnavailable('Online booking is not available yet for the connected property system');
  }

  async cancelReservation(crsBookingRef: string): Promise<void> {
    // This client never creates reservations, so there is nothing of ours to cancel in HotSoft.
    logger.warn('[hotsoft] cancellation not sent: HotSoft has no reservation API', { crsBookingRef });
  }
}
