import type { RatePlanCode } from '@prisma/client';
import { env } from '../../config/env';
import { logger } from '../../lib/logger';
import { prisma } from '../../lib/prisma';
import { getInventoryClient } from '../../lib/inventory';
import type { OccupancyConfig, RateCard, Resort, Restrictions, RoomFacts, RoomSourceDetails, RoomTypeAvailability, RoomTypeRates, RoomUnit } from '../../lib/inventory';
import { TtlCache } from '../../lib/inventory/cache';
import { ApiError } from '../../utils/apiError';
import { validateStayDates } from '../booking/dates';
import { agencyPriceLines, pricePlansFromAxis, priceDayUseFromAxis, ratesForAgency, type AgencyPriceLine, type ComposedCharge } from '../pricing/pricing.service';
import { getTiers } from '../commercial/tiers';
import { computeGst, pricesIncludeGst } from '../finance/gst';
import { businessDateString } from '../../utils/businessDate';
import { applyChannelPolicy } from '../inventory/inventory.service';
import { canAddRooms } from './roomAdditions.service';
import { loadPropertyDetails, type PropertyDetailsView } from './propertyDetails.service';
import { getCategoryCovers, getRoomMedia } from './roomPhotos.service';
import { loadCatalogImages, type CatalogImageView } from './catalogImages.service';
import { freeRoomsByType, getRoomStatus, withFreeCounts, type FreeRoom } from './roomStatus.service';

// Short-TTL cache for availability reads (§10). Bypassed by the booking path's
// refresh-before-book fresh read.
const availabilityCache = new TtlCache<RoomTypeAvailability[]>(
  env.AVAILABILITY_CACHE_TTL_SECONDS * 1000,
);

/** For changed prices: this server must not keep offering the old ones. */
export const clearAvailabilityCache = (): void => availabilityCache.clear();

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export async function listResorts(): Promise<(Resort & PropertyDetailsView & { images: CatalogImageView[] })[]> {
  const [resorts, details, images] = await Promise.all([getInventoryClient().listResorts(), loadPropertyDetails(), loadCatalogImages()]);
  return resorts.map((r) => ({ ...r, ...details(r.id), images: images.of(r.id) }));
}

export interface BrowseRoom {
  resortId: string;
  resortName: string;
  location: string;
  roomTypeId: string;
  roomTypeName: string;
  /** The group the room type belongs to on the rate sheet, when the inventory source has groups. */
  segment?: string;
  /** How many rooms of this type exist, when the inventory source says so. */
  totalRooms?: number;
  maxOccupancy: number;
  /** Who fits, in words, when the source says so. */
  guestsText?: string;
  /** Adult and child limits for the room type, when the inventory source provides them. */
  maxAdults?: number;
  maxChildren?: number;
  /** Indicative "from" agency price per night (CRS base × agency markup, EP).
   *  The exact price is resolved once dates + occupancy + plan are chosen. */
  indicativePricePerNight: number;
  /** Its rooms by number, to find those with AC, a view or pets allowed. Absent when the source gives only a count. */
  rooms?: (RoomFacts & { key: string })[];
  /** Photo links, cover first: the room type's own, else a photo of one of its rooms, else the property's. */
  images: string[];
}

/** A failure only costs the covers, never the catalogue. */
const loadCovers = () =>
  getCategoryCovers().catch((err) => {
    logger.error('[catalog] room photos could not be loaded', { err: (err as Error).message });
    return new Map<string, string>();
  });

/**
 * Dateless catalog browse (per the room-first flow): every resort's room types
 * from CRS with an indicative from-price, so agents can browse before
 * picking dates. Availability is NOT asserted here — it is verified per-date
 * against both CRS and the portal channel policy at the next step
 * (searchAvailability) and again at commit.
 */
export async function browseRooms(agencyId: string): Promise<BrowseRoom[]> {
  const config = await prisma.commercialConfiguration.findFirst({ where: { agencyId, isCurrent: true } });
  if (!config) throw ApiError.conflict('Agency has no commercial configuration');
  const markupPct = Number(config.markupPct);

  const axis = getInventoryClient();
  const [resorts, images, covers] = await Promise.all([axis.listResorts(), loadCatalogImages(), loadCovers()]);
  const perResort = await Promise.all(resorts.map((r) => axis.listRoomTypes(r.id)));

  const rooms: BrowseRoom[] = [];
  resorts.forEach((resort, i) => {
    for (const rt of perResort[i]) {
      // A source that prices by tier gives the final agency price; otherwise the markup applies.
      const fromPrice = rt.tierBaseRates ? rt.tierBaseRates[config.tier.toUpperCase()] ?? 0 : round2(rt.baseRatePerNight * (1 + markupPct / 100));
      if (fromPrice <= 0) continue; // no tariff: would show agents a price of ₹0
      const own = images.of(resort.id, rt.roomTypeId).map((i) => i.url);
      const cover = covers.get(rt.roomTypeId);
      rooms.push({
        resortId: resort.id,
        resortName: resort.name,
        location: resort.location,
        roomTypeId: rt.roomTypeId,
        roomTypeName: rt.roomTypeName,
        segment: rt.segment,
        totalRooms: rt.totalRooms,
        maxOccupancy: rt.maxOccupancy,
        guestsText: rt.guestsText,
        maxAdults: rt.occupancy?.maxAdults,
        maxChildren: rt.occupancy?.maxChildren,
        indicativePricePerNight: fromPrice,
        rooms: rt.units?.map(({ key, ac, view, pets }) => ({ key, ac, view, pets })),
        images: own.length > 0 ? own : cover ? [cover] : images.of(resort.id).map((i) => i.url),
      });
    }
  });
  return rooms;
}

export interface CategoryRoom extends RoomFacts {
  key: string;
  code: string;
  features: string[];
  /** Free tonight by the reservation sheet; absent when the sheet does not have the room or could not be read. */
  free?: boolean;
  images: string[];
  videos: string[];
}

export interface RoomNumbers {
  resortId: string;
  resortName: string;
  roomTypeId: string;
  roomTypeName: string;
  rooms: { key: string; code: string }[];
}

/** Every room number by room type, for the search box. Agencies get only the types that have a price, as when browsing. */
export async function listRoomNumbers({ pricedOnly }: { pricedOnly: boolean }): Promise<RoomNumbers[]> {
  const inventory = getInventoryClient();
  const resorts = await inventory.listResorts();
  const perResort = await Promise.all(resorts.map((r) => inventory.listRoomTypes(r.id)));
  return resorts.flatMap((resort, i) =>
    perResort[i]
      .filter((t) => !pricedOnly || [t.baseRatePerNight, ...Object.values(t.tierBaseRates ?? {})].some((rate) => rate > 0))
      .map((t) => ({ resortId: resort.id, resortName: resort.name, roomTypeId: t.roomTypeId, roomTypeName: t.roomTypeName, rooms: (t.units ?? []).map(({ key, code }) => ({ key, code })) })),
  );
}

/** The rooms of one type by number, for agencies. Only free or not is told, never why a room is not free. */
export async function listCategoryRooms(resortId: string, roomTypeId: string): Promise<CategoryRoom[]> {
  const inventory = getInventoryClient();
  const type = (await inventory.listRoomTypes(resortId)).find((r) => r.roomTypeId === roomTypeId);
  if (!type) throw ApiError.notFound('Room type not found');

  const tonight = businessDateString();
  const tomorrow = new Date(Date.parse(tonight) + 86_400_000).toISOString().slice(0, 10);
  const status = inventory.countsExistingRooms ? await getRoomStatus(tonight, tomorrow).catch(() => null) : null;
  const inSheet = new Map((status?.categories ?? []).flatMap((c) => c.rooms).map((r) => [r.key, r]));
  const rooms = (type.units ?? []).map(({ key, code, features, ac, view, pets }): CategoryRoom => {
    const found = inSheet.get(key);
    return { key, code: found?.code ?? code, features, ac: found ? found.ac : ac, view, pets, free: found && found.nights.every((n) => n === 'free'), images: [], videos: [] };
  });
  await addRoomMedia(rooms);
  return rooms;
}

export interface CatalogAvailabilityQuery {
  resortId: string;
  checkIn: string;
  checkOut?: string; // optional for DAY_USE (same-day)
  stayType?: 'OVERNIGHT' | 'DAY_USE'; // default OVERNIGHT
  guests: number;
  adults?: number;
  children?: number;
  childAges?: number[];
  extraBeds?: number;
}

export interface PlanPrice {
  plan: RatePlanCode;
  pricePerNight: number;
  priceTotal: number;
  /** How priceTotal is made up, at agency prices (no net rate or markup exposed). */
  lines: AgencyPriceLine[];
  /** GST of priceTotal (same calculation as invoicing). `included`: it is part of priceTotal, else the invoice adds it. */
  gst: { rate: number; amount: number; totalWithGst: number; included: boolean };
  /** The same plan with a sales person's coupon code: the typed price, without the 5% on top.
   *  Absent when a code changes nothing for this room. */
  withCoupon?: { priceTotal: number; gstAmount: number; totalWithGst: number };
}

export interface PricedRoomType {
  /** Set when nobody can say how many are free: `availableCount` is then how many rooms exist. */
  availabilityUnknown?: true;
  roomTypeId: string;
  roomTypeName: string;
  maxOccupancy: number;
  maxAdults?: number;
  maxChildren?: number;
  availableCount: number;
  /** The free rooms themselves, when the source of the count names them. Photos cover first. */
  freeRooms?: (FreeRoom & { images: string[]; videos: string[] })[];
  nights: number;
  // Rate-plan-aware pricing (v3 §2). Only the AGENCY price is exposed.
  plans: PlanPrice[];
  // Back-compat: the cheapest plan's price.
  agencyPricePerNight: number;
  agencyPriceTotal: number;
}

/** The stay, guests and agency terms that a room is priced with. */
async function pricingContext(query: CatalogAvailabilityQuery, agencyId: string) {
  const config = await prisma.commercialConfiguration.findFirst({ where: { agencyId, isCurrent: true } });
  if (!config) throw ApiError.conflict('Agency has no commercial configuration');
  const markupPct = Number(config.markupPct);
  // The agency's GSTIN decides intra- vs inter-state GST, exactly as on the invoice.
  const agency = await prisma.agency.findUnique({ where: { id: agencyId }, select: { gstin: true } });
  return { ...stayContext(query), terms: { tier: config.tier, markupPct }, agency };
}

/** The stay and guests that a room is priced for. */
function stayContext(query: CatalogAvailabilityQuery) {
  // v4 §1 — overnight or same-day day-use. Day-use collapses to a single date.
  const stayType = query.stayType ?? 'OVERNIGHT';
  const { checkIn: checkInDate, checkOut: checkOutDate, nights } = validateStayDates(query.checkIn, query.checkOut, stayType);
  const checkOutStr = stayType === 'DAY_USE' ? query.checkIn : query.checkOut!;

  const adults = query.adults ?? query.guests;
  const childAges = query.childAges;
  const children = childAges ? childAges.length : query.children ?? 0;
  const extraBeds = query.extraBeds ?? 0;
  const guests = adults + children;
  const occupancy = { adults, children, extraBeds, childAges };
  return { stayType, checkInDate, checkOutDate, nights, checkOutStr, guests, occupancy };
}

type CountedRoom = RoomTypeAvailability & { availabilityUnknown?: true; freeRooms?: FreeRoom[] };

/**
 * Rooms this agency could book for the stay. When the source only knows how many rooms exist, the free
 * ones come from the reservation sheet. The channel policy is applied on top of that.
 */
async function openRooms(resortId: string, rooms: RoomTypeAvailability[], { checkInDate, checkOutDate, checkOutStr }: ReturnType<typeof stayContext>, checkIn: string, agencyId: string): Promise<CountedRoom[]> {
  if (!getInventoryClient().countsExistingRooms || rooms.length === 0) return applyChannelPolicy(resortId, rooms, checkInDate, checkOutDate, agencyId);
  const free = await getRoomStatus(checkIn, checkOutStr).then(freeRoomsByType, () => null);
  const counted: CountedRoom[] = withFreeCounts(rooms, free && new Map([...free].map(([type, list]) => [type, list.length])));
  const open: CountedRoom[] = await applyChannelPolicy(resortId, counted, checkInDate, checkOutDate, agencyId);
  // Never more rooms than the policy lets this agency book.
  return open.map((room) => (room.availabilityUnknown ? room : { ...room, freeRooms: free?.get(room.roomTypeId)?.slice(0, room.availableCount) }));
}

/** A room at the agency's price, or null when it can't be sold for this stay and these guests. */
async function priceRoom(
  rt: CountedRoom,
  query: CatalogAvailabilityQuery,
  { terms, agency, stayType, nights, checkOutStr, occupancy }: Awaited<ReturnType<typeof pricingContext>>,
): Promise<PricedRoomType | null> {
  // v4 §1 — rate plans, occupancy and restrictions come from CRS. The
  // enriched availability read carries them; fall back to a dated rates read.
  const sourceRates: RoomTypeRates | null =
    rt.ratePlans && rt.occupancy
      ? {
          roomTypeId: rt.roomTypeId,
          roomTypeName: rt.roomTypeName,
          occupancy: rt.occupancy,
          ratePlans: rt.ratePlans,
          restrictions: rt.restrictions ?? { minNights: 1, closedToArrival: false, closedToDeparture: false, stopSell: false },
          dayUse: rt.dayUse,
        }
      : await getInventoryClient().getRoomTypeRates({
          resortId: query.resortId,
          roomTypeId: rt.roomTypeId,
          checkIn: query.checkIn,
          checkOut: checkOutStr,
          stayType,
        });
  const priced = sourceRates && ratesForAgency(sourceRates, terms);
  if (!priced) return null; // unavailable / no price for this agency's tier
  const { rates, markupPct } = priced;
  if (rates.restrictions.stopSell) return null;
  // v4 §1 — CTA/CTD: can't start a stay on a closed-to-arrival date, or end one on
  // a closed-to-departure date (CTD is overnight-only). Hide such rooms from results.
  if (rates.restrictions.closedToArrival) return null;
  if (stayType === 'OVERNIGHT' && rates.restrictions.closedToDeparture) return null;

  let charges: ComposedCharge[];
  if (stayType === 'DAY_USE') {
    if (!rates.dayUse?.available) return null; // day-use not offered for this room
    try {
      charges = [priceDayUseFromAxis(rates, occupancy, markupPct)];
    } catch {
      return null; // occupancy invalid for day-use
    }
  } else {
    charges = pricePlansFromAxis(rates, occupancy, markupPct);
  }
  if (charges.length === 0) return null; // occupancy invalid / no rate for this room

  const gstOf = (price: number) => computeGst({ taxableValue: price, nights, resortId: query.resortId, recipientGstin: agency?.gstin, priceIncludesGst: pricesIncludeGst(query.resortId) });
  // What a coupon code would make each plan cost; the booking prices it the same way.
  const couponRates = sourceRates && ratesForAgency(sourceRates, terms, { coupon: true });
  const couponCharges: ComposedCharge[] = [];
  if (couponRates) {
    try {
      couponCharges.push(...(stayType === 'DAY_USE' ? [priceDayUseFromAxis(couponRates.rates, occupancy, couponRates.markupPct)] : pricePlansFromAxis(couponRates.rates, occupancy, couponRates.markupPct)));
    } catch {
      // No coupon price: the plan shows none.
    }
  }
  const plans: PlanPrice[] = charges.map((c) => {
    const gst = gstOf(c.agencyPrice);
    const cc = couponCharges.find((x) => x.plan === c.plan);
    const cg = cc && cc.agencyPrice < c.agencyPrice ? gstOf(cc.agencyPrice) : null;
    return {
      plan: c.plan,
      // Day-use has no nights — the per-"night" figure is the single use charge.
      pricePerNight: nights > 0 ? round2(c.agencyPrice / nights) : c.agencyPrice,
      priceTotal: c.agencyPrice,
      lines: agencyPriceLines(c),
      gst: { rate: gst.gstRate, amount: round2(gst.cgst + gst.sgst + gst.igst), totalWithGst: gst.invoiceTotal, included: pricesIncludeGst(query.resortId) },
      ...(cc && cg && { withCoupon: { priceTotal: cc.agencyPrice, gstAmount: round2(cg.cgst + cg.sgst + cg.igst), totalWithGst: cg.invoiceTotal } }),
    };
  });
  return {
    roomTypeId: rt.roomTypeId,
    roomTypeName: rt.roomTypeName,
    maxOccupancy: rt.maxOccupancy,
    maxAdults: rt.occupancy?.maxAdults,
    maxChildren: rt.occupancy?.maxChildren,
    availableCount: rt.availableCount,
    availabilityUnknown: rt.availabilityUnknown,
    nights,
    plans,
    agencyPricePerNight: plans[0].pricePerNight,
    agencyPriceTotal: plans[0].priceTotal,
  };
}

/** A failure only costs the photos and videos, never the search. */
async function addRoomMedia(rooms: { key: string; images: string[]; videos: string[] }[]): Promise<void> {
  if (rooms.length === 0) return;
  try {
    const { photos, videos } = await getRoomMedia(rooms.map((room) => room.key));
    for (const room of rooms) {
      room.images = photos[room.key] ?? [];
      room.videos = videos[room.key] ?? [];
    }
  } catch (err) {
    logger.error('[catalog] room photos could not be loaded', { err: (err as Error).message });
  }
}

export interface StaySearch {
  /** The room types this agency can book. */
  roomTypes: PricedRoomType[];
  /** Those without a free room, with what the stay would cost. For comparing prices only. */
  full: { roomTypeId: string; priceTotal: number }[];
}

/** Every room type that takes these guests, at the agency's price. */
export async function searchStay(query: CatalogAvailabilityQuery, agencyId: string): Promise<StaySearch> {
  const context = await pricingContext(query, agencyId);
  const { stayType, checkOutStr, guests } = context;

  const key = `${query.resortId}:${query.checkIn}:${checkOutStr}:${stayType}:${guests}`;
  let rooms = availabilityCache.get(key);
  if (!rooms) {
    rooms = await getInventoryClient().searchAvailability({ resortId: query.resortId, checkIn: query.checkIn, checkOut: checkOutStr, stayType, guests });
    availabilityCache.set(key, rooms);
  }

  // v3 §3 — apply the B2B channel policy (stop-sell / caps / allotments) to the
  // live CRS availability before display. Per-agency, so applied post-cache.
  const open = await openRooms(query.resortId, rooms, context, query.checkIn, agencyId);

  const results: PricedRoomType[] = [];
  for (const rt of open) {
    const priced = await priceRoom(rt, query, context);
    if (priced) results.push({ ...priced, freeRooms: rt.freeRooms?.map((room) => ({ ...room, images: [], videos: [] })) });
  }
  await addRoomMedia(results.flatMap((rt) => rt.freeRooms ?? []));

  const openIds = new Set(open.map((rt) => rt.roomTypeId));
  const taken = await Promise.all(rooms.filter((rt) => !openIds.has(rt.roomTypeId)).map((rt) => priceRoom(rt, query, context)));
  const full = taken.flatMap((rt) => (rt ? [{ roomTypeId: rt.roomTypeId, priceTotal: Math.min(...rt.plans.map((p) => p.priceTotal)) }] : []));
  return { roomTypes: results, full };
}

export async function searchAvailability(query: CatalogAvailabilityQuery, agencyId: string): Promise<PricedRoomType[]> {
  return (await searchStay(query, agencyId)).roomTypes;
}

export interface TierQuote {
  roomTypeId: string;
  roomTypeName: string;
  maxOccupancy: number;
  /** Cheapest plan for the whole stay, by tier. A tier that has no price is left out. */
  tiers: Record<string, { total: number; totalWithGst: number }>;
}

/** Admin: every tier's price for a stay. Agencies with their own markup may see other prices where a markup applies. */
export async function quoteByTier(query: CatalogAvailabilityQuery): Promise<TierQuote[]> {
  const stay = stayContext(query);
  const found = await getInventoryClient().searchAvailability({ resortId: query.resortId, checkIn: query.checkIn, checkOut: stay.checkOutStr, stayType: stay.stayType, guests: stay.guests });
  const rooms = await applyChannelPolicy(query.resortId, found, stay.checkInDate, stay.checkOutDate, null);
  const quotes: TierQuote[] = [];
  for (const rt of rooms) {
    const tiers: TierQuote['tiers'] = {};
    for (const [tier, { markupPct }] of Object.entries(getTiers())) {
      const priced = await priceRoom(rt, query, { ...stay, terms: { tier, markupPct }, agency: null });
      if (priced) tiers[tier] = { total: priced.agencyPriceTotal, totalWithGst: priced.plans[0].gst.totalWithGst };
    }
    if (Object.keys(tiers).length > 0) quotes.push({ roomTypeId: rt.roomTypeId, roomTypeName: rt.roomTypeName, maxOccupancy: rt.maxOccupancy, tiers });
  }
  return quotes;
}

/** One agency's price of every room type for a stay, also of types that are full. Cheapest plan. */
export async function quoteForAgency(query: CatalogAvailabilityQuery, agencyId: string): Promise<{ roomTypeId: string; roomTypeName: string; total: number; totalWithGst: number }[]> {
  const context = await pricingContext(query, agencyId);
  const rooms = await getInventoryClient().searchAvailability({ resortId: query.resortId, checkIn: query.checkIn, checkOut: context.checkOutStr, stayType: context.stayType, guests: context.guests });
  const priced = await Promise.all(rooms.map((rt) => priceRoom(rt, query, context)));
  return priced.flatMap((p) => (p ? [{ roomTypeId: p.roomTypeId, roomTypeName: p.roomTypeName, total: p.agencyPriceTotal, totalWithGst: p.plans[0].gst.totalWithGst }] : []));
}

export interface RoomCheck {
  /** Rooms this agency could book for the stay, never cached by the portal's own search. */
  availableCount: number;
  /** Set when nobody can say how many are free. */
  availabilityUnknown?: true;
  /** The room at the agency's price; null when none is free or it doesn't take these guests. */
  room: PricedRoomType | null;
}

/** Live availability of one room type. Never cached, unlike the search across a property. */
export async function checkRoom(query: CatalogAvailabilityQuery & { roomTypeId: string }, agencyId: string): Promise<RoomCheck> {
  const context = await pricingContext(query, agencyId);
  const live = await getInventoryClient().getRoomType(query.resortId, query.roomTypeId, { checkIn: query.checkIn, checkOut: context.checkOutStr });
  if (!live) throw ApiError.notFound('Room type not found');
  const [open] = await openRooms(query.resortId, [live], context, query.checkIn, agencyId);
  if (!open) return { availableCount: 0, room: null };
  // This read carries no dated rates, so priceRoom fetches them for the stay.
  return { availableCount: open.availableCount, availabilityUnknown: open.availabilityUnknown, room: await priceRoom({ ...open, ratePlans: undefined }, query, context) };
}

// --- Admin read-through of CRS rates/restrictions (v4 §1) ---------------
// CRS is the source of truth for rate plans, occupancy and restrictions.
// This gives Admin a read-only window into what CRS serves for a resort +
// date range (NET rates, before the per-agency markup the portal applies).

export interface AxisRatesRoom {
  resortId: string;
  resortName: string;
  roomTypeId: string;
  roomTypeName: string;
  availableCount: number;
  occupancy: OccupancyConfig;
  restrictions: Restrictions;
  dayUseRate: number | null;
  plans: { plan: RatePlanCode; nights: number; avgNightlyRate: number; totalRate: number }[];
}

export interface AxisRatesOverview {
  resorts: Resort[];
  resortId: string;
  rooms: AxisRatesRoom[];
}

export interface AdminCatalogResort extends PropertyDetailsView {
  id: string;
  name: string;
  location: string;
  roomCount: number;
  images: CatalogImageView[];
  rooms: { roomTypeId: string; roomTypeName: string; maxOccupancy: number; guestsText?: string; baseRatePerNight: number; tierRates?: Record<string, number>; dayUseRate: number | null; details?: RoomSourceDetails; totalRooms?: number; units?: RoomUnit[]; segment?: string; added?: boolean; images: CatalogImageView[]; roomCoverUrl?: string }[];
}

/** Admin read-only catalog: every CRS resort with its room types (source of truth). */
export async function getAdminCatalog(): Promise<{ resorts: AdminCatalogResort[]; canAddRooms: boolean }> {
  const axis = getInventoryClient();
  const [resorts, images, covers, details] = await Promise.all([
    axis.listResorts(),
    loadCatalogImages(),
    loadCovers(),
    loadPropertyDetails(),
  ]);
  const roomTypes = await Promise.all(resorts.map((r) => axis.listRoomTypes(r.id)));
  const out = resorts.map((r, i): AdminCatalogResort => {
    const rooms = roomTypes[i];
    return {
      id: r.id,
      name: r.name,
      location: r.location,
      ...details(r.id),
      roomCount: rooms.length,
      images: images.of(r.id),
      rooms: rooms.map((rt) => ({
        roomTypeId: rt.roomTypeId,
        roomTypeName: rt.roomTypeName,
        maxOccupancy: rt.maxOccupancy,
        guestsText: rt.guestsText,
        baseRatePerNight: rt.baseRatePerNight,
        tierRates: rt.tierBaseRates,
        dayUseRate: rt.dayUse?.available ? rt.dayUse.ratePerUse : null,
        details: rt.sourceDetails,
        totalRooms: rt.sourceDetails?.totalRooms ?? rt.totalRooms,
        units: rt.units,
        segment: rt.segment,
        added: rt.added,
        images: images.of(r.id, rt.roomTypeId),
        roomCoverUrl: covers.get(rt.roomTypeId),
      })),
    };
  });
  return { resorts: out, canAddRooms: canAddRooms() };
}

/** Admin: every season's prices. `rateCard` is null when the source has only dated rates. */
export async function getRateCard(resortId: string | undefined, date: string): Promise<{ resorts: Resort[]; resortId: string; rateCard: RateCard | null }> {
  const client = getInventoryClient();
  const resorts = await client.listResorts();
  const id = resortId ?? resorts[0]?.id ?? '';
  if (id && !resorts.some((r) => r.id === id)) throw ApiError.notFound('Property not found');
  return { resorts, resortId: id, rateCard: (id && (await client.getRateCard?.(id, date))) || null };
}

export async function getAxisRatesOverview(resortId: string | undefined, checkIn: string, checkOut: string): Promise<AxisRatesOverview> {
  const axis = getInventoryClient();
  const resorts = await axis.listResorts();
  const effectiveResortId = resortId ?? resorts[0]?.id;
  if (!effectiveResortId) return { resorts, resortId: '', rooms: [] };
  const resort = resorts.find((r) => r.id === effectiveResortId);
  if (!resort) throw ApiError.notFound('Property not found');

  const catalog = await axis.listRoomTypes(effectiveResortId);
  const dated = await Promise.all(
    catalog.map(async (rt) => {
      const query = { resortId: effectiveResortId, roomTypeId: rt.roomTypeId, checkIn, checkOut };
      const [rates, live] = await Promise.all([axis.getRoomTypeRates(query), axis.getRoomType(effectiveResortId, rt.roomTypeId, { checkIn, checkOut })]);
      return { rt, rates, live };
    }),
  );
  const rooms: AxisRatesRoom[] = [];
  for (const { rt, rates, live } of dated) {
    if (!rates || !live) continue;
    const plans = rates.ratePlans.map((rp) => {
      const nights = rp.dailyRates.length;
      const totalRate = round2(rp.dailyRates.reduce((s, d) => s + d.rate, 0));
      return { plan: rp.plan, nights, avgNightlyRate: nights ? round2(totalRate / nights) : totalRate, totalRate };
    });
    rooms.push({
      resortId: effectiveResortId,
      resortName: resort.name,
      roomTypeId: rt.roomTypeId,
      roomTypeName: rt.roomTypeName,
      availableCount: live.availableCount,
      occupancy: rates.occupancy,
      restrictions: rates.restrictions,
      dayUseRate: rates.dayUse?.available ? rates.dayUse.ratePerUse : null,
      plans,
    });
  }
  return { resorts, resortId: effectiveResortId, rooms };
}

/** What the public landing page shows of each property. Open to anyone: never add prices or availability here. */
export interface ShowcaseProperty {
  id: string;
  name: string;
  location: string;
  description: string;
  features: string[];
  photos: string[];
  /** Rooms in all, when the source gives every category's count. */
  totalRooms: number | null;
  categories: { id: string; name: string; maxGuests: number; guestsText?: string; photo?: string }[];
}

let showcaseCache: { at: number; data: ShowcaseProperty[] } | null = null;
const SHOWCASE_TTL_MS = 10 * 60_000;

/** The properties, their photos and room categories for the public landing page. Kept for ten minutes. */
export async function getShowcase(): Promise<ShowcaseProperty[]> {
  if (showcaseCache && Date.now() - showcaseCache.at < SHOWCASE_TTL_MS) return showcaseCache.data;
  const axis = getInventoryClient();
  const [resorts, images, covers, details] = await Promise.all([axis.listResorts(), loadCatalogImages(), loadCovers(), loadPropertyDetails()]);
  const roomTypes = await Promise.all(resorts.map((r) => axis.listRoomTypes(r.id)));
  const data = resorts.map((r, i): ShowcaseProperty => {
    const types = roomTypes[i];
    const categories = types.map((rt) => ({
      id: rt.roomTypeId,
      name: rt.roomTypeName,
      maxGuests: rt.maxOccupancy,
      guestsText: rt.guestsText,
      photo: images.of(r.id, rt.roomTypeId)[0]?.url ?? covers.get(rt.roomTypeId),
    }));
    const own = images.of(r.id).map((img) => img.url);
    const counts = types.map((rt) => rt.sourceDetails?.totalRooms ?? rt.totalRooms);
    const { description, features } = details(r.id);
    return {
      id: r.id,
      name: r.name,
      location: r.location,
      description,
      features,
      photos: (own.length > 0 ? own : [...new Set(categories.flatMap((c) => c.photo ?? []))]).slice(0, 8),
      totalRooms: counts.every((n) => n != null) ? counts.reduce<number>((s, n) => s + (n ?? 0), 0) : null,
      categories,
    };
  });
  showcaseCache = { at: Date.now(), data };
  return data;
}
