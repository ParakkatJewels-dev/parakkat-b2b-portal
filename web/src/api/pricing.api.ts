import { httpClient } from './httpClient';
import type { PropertyMap, RoomFacts } from '../types/booking';
import type { CatalogImage } from './catalogImages.api';
import type { PropertyVideo } from './propertyVideos.api';
import type { AvailabilityParams } from './booking.api';

export type RatePlan = 'EP' | 'CP' | 'MAP' | 'AP';

// --- v4 §1 — CRS read-through (source of truth; net rates, pre-markup) ---
export interface AxisRatesRoom {
  resortId: string;
  resortName: string;
  roomTypeId: string;
  roomTypeName: string;
  availableCount: number;
  occupancy: {
    baseOccupancy: number;
    maxAdults: number;
    maxChildren: number;
    maxOccupancy: number;
    extraAdultCharge: number;
    childCharge: number;
    extraBedCharge: number;
  };
  restrictions: {
    minNights: number;
    maxNights?: number;
    closedToArrival: boolean;
    closedToDeparture: boolean;
    stopSell: boolean;
  };
  dayUseRate: number | null;
  plans: { plan: RatePlan; nights: number; avgNightlyRate: number; totalRate: number }[];
}

export interface AxisRatesOverview {
  resorts: { id: string; name: string; location: string }[];
  resortId: string;
  rooms: AxisRatesRoom[];
}

export async function getAxisRates(params: { resortId?: string; checkIn: string; checkOut: string }): Promise<AxisRatesOverview> {
  return (await httpClient.get('/catalog/axis-rates', { params })).data;
}

/** Prices by tier (A/B/C), per night with GST. */
export type TierRates = Record<string, number>;
/** Nights from `from` to `to`, both included (YYYY-MM-DD). */
export interface Nights {
  from: string;
  to: string;
}
export interface CalendarDates extends Nights {
  seasonId: string;
  note?: string;
}
/** A season of the admin's own takes the prices of `base`, changed by a percentage. */
export interface SeasonDetails {
  name: string;
  base: string;
  changePct: number;
}
export interface RateCard {
  date: string;
  /** The season id of `date`. */
  season: string;
  weekend: boolean;
  /** `dates` are the season's nights in `calendar`, as inclusive YYYY-MM-DD ranges. */
  seasons: { id: string; name: string; dates: [from: string, to: string][]; /** Set for a season an admin added. */ added?: Omit<SeasonDetails, 'name'> }[];
  /** A year in date order. */
  calendar: CalendarDates[];
  rooms: {
    roomTypeId: string;
    roomTypeName: string;
    segment?: string;
    maxGuests: number;
    guestsText?: string;
    onDate: TierRates | null;
    /** What agents and agencies pay for the same night: the price above plus 5%. */
    onDateForAgencies?: TierRates | null;
    prices: Record<string, { weekday: TierRates; weekend: TierRates }>;
    /** Ids of the seasons whose prices an admin set by hand. */
    changed: string[];
  }[];
}

/** Admin: every season's prices. `rateCard` is null when the source has only dated rates. */
export async function getRateCard(params: { resortId?: string; date: string }): Promise<{ resorts: { id: string; name: string }[]; resortId: string; rateCard: RateCard | null }> {
  return (await httpClient.get('/catalog/admin/rate-card', { params })).data;
}

// --- Admin catalog (CRS resorts + room types; read-only) ----------------
/** Everything the property system lists for a room type (net rates; admin only). */
export interface CatalogRoomDetails {
  facility: string;
  totalRooms: number;
  maxGuests: number;
  maxChildren: number;
  maxExtraBeds: number;
  maxInfants: number;
  rates: { serialNo: number; single: number; double: number; extraBed: number; child: number; extraBedChild: number; infant: number }[];
}
export interface CatalogRoom {
  roomTypeId: string;
  roomTypeName: string;
  maxOccupancy: number;
  /** Who fits, in words, when known: "2 adults + 1 child". */
  guestsText?: string;
  baseRatePerNight: number;
  /** Lowest agency price per tier (A/B/C), when the source sets prices by tier. No markup is added. */
  tierRates?: Record<string, number>;
  dayUseRate: number | null;
  details?: CatalogRoomDetails;
  /** How many rooms of this type exist, when the source says. */
  totalRooms?: number;
  /** The rooms the source lists one by one; absent or empty when it gives only a count. `key` is the room number. */
  units?: (RoomFacts & { key: string; code: string; features: string[]; /** True when added in this portal, so that it can be removed. */ added?: boolean })[];
  /** "Family / Group" or "Couples / Single", as on the rate sheet; absent when the source has no groups. */
  segment?: string;
  /** True for a category added in this portal. */
  added?: boolean;
  /** Photos added in this portal, cover first. */
  images: CatalogImage[];
  /** A photo of one of its rooms, for a category without photos of its own. */
  roomCoverUrl?: string;
}
export interface CatalogResort {
  id: string;
  name: string;
  location: string;
  /** What an admin wrote about the property; empty until then. */
  description?: string;
  features?: string[];
  map?: PropertyMap;
  videos?: PropertyVideo[];
  roomCount: number;
  images: CatalogImage[];
  rooms: CatalogRoom[];
}

export interface TierQuote {
  roomTypeId: string;
  roomTypeName: string;
  maxOccupancy: number;
  /** Price of the whole stay by tier. A tier that has no price is absent. */
  tiers: Record<string, { total: number; totalWithGst: number }>;
}

/** Admin: every tier's prices for a stay. */
export async function getTierQuote(params: Omit<AvailabilityParams, 'childAges'>): Promise<TierQuote[]> {
  return (await httpClient.get('/catalog/admin/quote', { params })).data.roomTypes;
}

/** free: white and empty in the sheet. named: a guest or agent is written in. marked: coloured or unclear. */
export type NightStatus = 'free' | 'named' | 'marked';
export interface RoomStatus {
  readAt: string;
  nights: string[];
  /** By room type. `key` is the room number without its ac note; `roomTypeId` is null for a number that is in no type. */
  categories: { name: string; rooms: (RoomFacts & { key: string; code: string; roomTypeId: string | null; nights: NightStatus[] })[] }[];
}

/** Admin: free and taken rooms per night, from the reservation team's sheet. */
export async function getRoomStatus(params: { checkIn: string; checkOut: string }): Promise<RoomStatus> {
  return (await httpClient.get('/catalog/admin/room-status', { params })).data;
}

/** How a cell looks, where it differs from a plain white one with black 10 point Arial. */
export interface ChartStyle {
  fill?: string;
  color?: string;
  font?: string;
  /** In points. */
  size?: number;
  bold?: true;
  italic?: true;
  strike?: true;
  underline?: true;
  align?: 'center' | 'right';
  valign?: 'top' | 'middle';
  wrap?: true;
  borders?: Partial<Record<'top' | 'right' | 'bottom' | 'left', string>>;
}
/** Text, number of its style, and how many columns and rows it covers. Null when a merged cell covers it. */
export type ChartCell = [text: string, style: number, columns?: number, rows?: number] | null;
export interface AllocationChart {
  tabs: string[];
  tab: string;
  readAt: string;
  /** Name of the column with today's date; absent in other months. */
  todayColumn?: string;
  frozenColumns: number;
  columns: { name: string; width: number }[];
  styles: ChartStyle[];
  rows: { number: number; height: number; cells: ChartCell[] }[];
}

/** Admin: a tab of the reservation team's sheet as it looks there. Without a tab: this month. */
export async function getAllocationChart(tab?: string): Promise<AllocationChart> {
  return (await httpClient.get('/catalog/admin/allocation-chart', { params: { tab } })).data;
}

/** Admin: photo (cover first) and video links by room number. Rooms without any are absent. */
export async function getRoomMedia(rooms: string[]): Promise<{ photos: Record<string, string[]>; videos?: Record<string, string[]> }> {
  return (await httpClient.get('/catalog/admin/room-photos', { params: { rooms: rooms.join(',') } })).data;
}

export async function getAdminCatalog(): Promise<{ resorts: CatalogResort[]; /** False when the property system manages the rooms. */ canAddRooms?: boolean }> {
  return (await httpClient.get('/catalog/admin/overview')).data;
}

// --- Categories and rooms added in this portal. The Google Sheet is never changed. ---
export type TierPrices = Record<'A' | 'B' | 'C', number>;

export async function addRoomType(body: { resortId: string; name: string; maxGuests: number; prices?: { weekday: TierPrices; weekend: TierPrices } }): Promise<void> {
  await httpClient.post('/catalog/admin/room-types', body);
}

export async function removeRoomType(id: string): Promise<void> {
  await httpClient.delete(`/catalog/admin/room-types/${encodeURIComponent(id)}`);
}

export async function setPropertyDetails(resortId: string, body: { description: string; features: string[]; map: PropertyMap | null }): Promise<void> {
  await httpClient.put(`/catalog/admin/properties/${encodeURIComponent(resortId)}/details`, body);
}

// --- Season dates and prices ---
export async function addSeasonDates(body: Nights & { resortId: string; season: { id: string } | SeasonDetails }): Promise<void> {
  await httpClient.post('/catalog/admin/season-dates', body);
}

/** `was` is how the dates were shown; `restSeasonId` is the season for nights that are taken out. */
export async function editSeason(id: string, body: { resortId: string; was: Nights[]; dates: Nights[]; restSeasonId?: string; details?: SeasonDetails }): Promise<void> {
  await httpClient.put(`/catalog/admin/seasons/${encodeURIComponent(id)}`, body);
}

export async function removeSeason(resortId: string, id: string): Promise<void> {
  await httpClient.delete(`/catalog/admin/seasons/${encodeURIComponent(id)}`, { params: { resortId } });
}

/** Without prices: back to the season's standard ones. */
export async function setSeasonPrices(body: { seasonId: string; roomTypeId: string; prices: { weekday: TierPrices; weekend: TierPrices } | null }): Promise<void> {
  await httpClient.put('/catalog/admin/season-prices', body);
}

export async function addRooms(body: { roomTypeId: string; codes: string[]; features: string[] }): Promise<void> {
  await httpClient.post('/catalog/admin/rooms', body);
}

/** Saves what is given about each room. Null: not known. What is left out stays as it was. */
export async function setRoomFacts(rooms: { key: string; ac?: boolean | null; view?: string | null; pets?: boolean | null }[]): Promise<void> {
  await httpClient.put('/catalog/admin/rooms/facts', { rooms });
}

/** Adds one photo to each of the rooms. */
export async function addRoomPhoto(file: Blob, { roomTypeId, codes }: { roomTypeId: string; codes: string[] }): Promise<void> {
  const form = new FormData();
  form.append('roomTypeId', roomTypeId);
  form.append('codes', codes.join(','));
  form.append('file', file, 'photo.jpg');
  await httpClient.post('/catalog/admin/rooms/photos', form);
}

export async function removeRoom(key: string): Promise<void> {
  await httpClient.delete(`/catalog/admin/rooms/${encodeURIComponent(key)}`);
}
