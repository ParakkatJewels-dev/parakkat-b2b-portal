import { httpClient } from './httpClient';
import type { Booking, BookingState, PricedRoomType, RatePlan, Resort, RoomFacts } from '../types/booking';

export async function listResorts(): Promise<Resort[]> {
  const res = await httpClient.get('/catalog/resorts');
  return res.data.resorts;
}

/** Dateless room-catalog browse (room-first flow). */
export interface BrowseRoom {
  resortId: string;
  resortName: string;
  location: string;
  roomTypeId: string;
  roomTypeName: string;
  /** The group the room type belongs to on the rate sheet, when there is one. */
  segment?: string;
  /** How many rooms of this type exist, when known. */
  totalRooms?: number;
  maxOccupancy: number;
  /** Who fits, in words, when known: "2 adults + 1 child". */
  guestsText?: string;
  /** Adult and child limits, when the inventory source provides them. */
  maxAdults?: number;
  maxChildren?: number;
  indicativePricePerNight: number;
  /** Its rooms by number, with what is known about each. */
  rooms?: (RoomFacts & { key: string })[];
  /** Photo links, cover first. */
  images: string[];
}

export interface CategoryRoom extends RoomFacts {
  key: string;
  /** The room number as the resort writes it. */
  code: string;
  features: string[];
  /** Free tonight; absent when the reservation sheet does not tell. */
  free?: boolean;
  images: string[];
  videos?: string[];
}

export async function getCategoryRooms(resortId: string, roomTypeId: string): Promise<CategoryRoom[]> {
  const res = await httpClient.get('/catalog/category-rooms', { params: { resortId, roomTypeId } });
  return res.data.rooms;
}

export async function browseRooms(): Promise<BrowseRoom[]> {
  const res = await httpClient.get('/catalog/rooms');
  return res.data.rooms;
}

export interface AvailabilityParams {
  resortId: string;
  checkIn: string;
  checkOut?: string; // optional for DAY_USE (same-day)
  stayType?: 'OVERNIGHT' | 'DAY_USE'; // v4 §1 — default OVERNIGHT
  guests: number;
  adults?: number;
  children?: number;
  childAges?: number[]; // v3 §2.2
  extraBeds?: number;
}

export interface StaySearch {
  /** The room types that can be booked. */
  roomTypes: PricedRoomType[];
  /** Those without a free room, with what the stay would cost. */
  full: { roomTypeId: string; priceTotal: number }[];
}

export async function searchAvailability(params: AvailabilityParams): Promise<StaySearch> {
  // v3 §2.2 — child ages travel as a CSV query param (e.g. childAges=4,9).
  const { childAges, ...rest } = params;
  const query = { ...rest, ...(childAges && childAges.length ? { childAges: childAges.join(',') } : {}) };
  const { data } = await httpClient.get('/catalog/availability', { params: query });
  return { roomTypes: data.roomTypes, full: data.full ?? [] };
}

/** Live answer for one room type. `room` is null when none is free or it can't be sold for this stay. */
export interface RoomCheck {
  availableCount: number;
  /** Set when nobody can say how many are free. */
  availabilityUnknown?: boolean;
  room: PricedRoomType | null;
}

export async function checkRoom(params: Omit<AvailabilityParams, 'childAges'> & { roomTypeId: string }): Promise<RoomCheck> {
  return (await httpClient.get('/catalog/room-availability', { params })).data;
}

export interface GuestInput {
  name?: string;
  phone?: string;
  email?: string;
  specialRequests?: string;
  idType?: string;
  idNumber?: string;
  roomingList?: string[];
}

export interface CreateBookingInput extends AvailabilityParams {
  // childAges (v3 §2.2) is inherited; in the POST body it is sent as a JSON array.
  roomTypeId: string;
  plan?: RatePlan;
  // B2B resale layer — per-booking override of the agency default markup.
  resaleMarkupPct?: number;
  /** A sales agent's coupon code. Saved with the booking for the agent's incentive. */
  couponCode?: string;
  guest?: GuestInput;
}

export async function createBooking(input: CreateBookingInput): Promise<Booking> {
  const res = await httpClient.post('/bookings', input);
  return res.data;
}

export interface GroupBookingResult {
  groupId: string | null;
  bookings: Booking[];
}

/** v3 §4 — create a multi-room group booking (aggregate credit gate). */
export async function createGroupBooking(lines: CreateBookingInput[]): Promise<GroupBookingResult> {
  const res = await httpClient.post('/bookings/group', { lines });
  return res.data;
}

/** Pay all awaiting-payment lines of a group in one checkout. */
export async function payGroup(groupId: string): Promise<{ bookings: Booking[] }> {
  const res = await httpClient.post(`/bookings/group/${groupId}/pay`);
  return res.data;
}

export async function payBooking(id: string): Promise<Booking> {
  const res = await httpClient.post(`/bookings/${id}/pay`);
  return res.data;
}

export async function cancelBooking(id: string): Promise<Booking> {
  const res = await httpClient.post(`/bookings/${id}/cancel`);
  return res.data;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface BookingListQuery {
  page: number;
  search?: string;
  category?: 'upcoming' | 'pending' | 'completed' | 'cancelled' | 'confirmed';
  /** Admin list only: just this agency's bookings. */
  agencyId?: string;
}

/** One page of bookings. `counts` covers all of them, whatever the search and filter. */
export interface BookingList<T> extends Paged<T> {
  counts: { all: number; upcoming: number; pending: number; completed: number; cancelled: number };
}

export interface BookingRow extends Booking {
  /** Rooms booked together in the same checkout, this one included. */
  roomsInGroup: number;
}

export async function listBookings(query: BookingListQuery): Promise<BookingList<BookingRow>> {
  const res = await httpClient.get('/bookings', { params: query });
  return res.data;
}

export interface AdminBookingRow extends BookingRow {
  agencyName: string;
}

export async function listAllBookings(query: BookingListQuery): Promise<BookingList<AdminBookingRow>> {
  const res = await httpClient.get('/bookings/admin', { params: query });
  return res.data;
}

/** v3 §7.2 — admin records a no-show (policy charge applied). */
export async function adminNoShow(id: string): Promise<Booking> {
  return (await httpClient.post(`/bookings/admin/${id}/no-show`)).data;
}

/** v3 §7.3 — admin cancels on the resort's behalf (full refund + reason). */
export async function adminResortCancel(id: string, reason: string): Promise<Booking> {
  return (await httpClient.post(`/bookings/admin/${id}/resort-cancel`, { reason })).data;
}

// --- v3 §5.2 — commit-failure / rebook queue (admin) ---
export interface RebookTaskRow {
  id: string;
  bookingId: string;
  status: 'PENDING' | 'ABANDONED';
  attempts: number;
  lastError: string | null;
  createdAt: string;
  agencyName: string;
  resortName: string;
  roomTypeName: string;
  paymentMode: 'PREPAY' | 'CREDIT';
  agencyPrice: string;
  checkIn: string;
  checkOut: string;
  bookingState: BookingState;
}

export async function listRebookQueue(): Promise<{ items: RebookTaskRow[] }> {
  return (await httpClient.get('/bookings/admin/rebook-queue')).data;
}

export async function runRebookQueue(): Promise<{ resolved: number; stillPending: number; abandoned: number }> {
  return (await httpClient.post('/bookings/admin/rebook/run')).data;
}

export async function retryRebook(bookingId: string): Promise<Booking> {
  return (await httpClient.post(`/bookings/admin/rebook/${bookingId}/retry`)).data;
}

export interface GuestBooking {
  id: string;
  resortName: string;
  checkIn: string;
  checkOut: string;
  state: BookingState;
  agencyPrice: number;
}

export interface GuestSummary {
  key: string;
  name: string;
  email: string | null;
  phone: string | null;
  stays: number;
  lastStay: string | null;
  totalSpend: number;
  frequent: boolean;
  bookings: GuestBooking[];
}

/** Guests derived from bookings' lead-guest data (agency-wide, or agent-scoped). */
export async function listGuests(): Promise<{ guests: GuestSummary[]; totalStays: number }> {
  return (await httpClient.get('/bookings/guests')).data;
}

/** Most rooms an agent or agency can book in one go here (the server enforces the same). */
export const MAX_ROOMS_PER_BOOKING = 5;

export interface SalesContact {
  name: string | null;
  phone: string | null;
  whatsappNumber: string | null;
  email: string;
}

/** The agency's sales contact: its relationship manager, or the sales executive who verified it. */
export async function getSalesContact(): Promise<SalesContact | null> {
  const res = await httpClient.get('/bookings/sales-contact');
  return res.data.contact ?? null;
}
