import { httpClient } from './httpClient';

export interface SalesAgentIncentive {
  userId: string;
  name: string | null;
  email: string;
  status: 'ACTIVE' | 'SUSPENDED';
  /** The working coupon code, or null before an admin makes one. */
  code: string | null;
  /** Checkouts made with the agent's codes (rooms booked together count once). */
  bookings: number;
  rooms: number;
  /** What the agencies pay for those rooms, in rupees. */
  value: number;
}

export interface CouponBooking {
  id: string;
  groupId: string | null;
  code: string;
  agencyName: string;
  agentName: string;
  /** Whose code it was. */
  salesUserId: string;
  salesName: string;
  resortName: string;
  roomTypeName: string;
  checkIn: string;
  nights: number;
  value: number;
  state: string;
  createdAt: string;
}

/** A full admin gets every sales agent; a sales agent gets only themselves. */
export async function listIncentives(): Promise<{ agents: SalesAgentIncentive[]; canGenerate: boolean }> {
  return (await httpClient.get('/coupons')).data;
}

export async function incentiveBookings(userId: string): Promise<CouponBooking[]> {
  return (await httpClient.get(`/coupons/${userId}/bookings`)).data.bookings;
}

/** Every booking made with a coupon code: all for a full admin, their own for sales staff. */
export async function incentiveBookingList(): Promise<CouponBooking[]> {
  return (await httpClient.get('/coupons/bookings')).data.bookings;
}

/** Whether a coupon code works, for checkout. */
export async function checkCoupon(code: string): Promise<{ valid: boolean; code: string | null }> {
  return (await httpClient.post('/coupons/check', { code })).data;
}

/** Gives a sales person the code the admin typed; their earlier code stops working. */
export async function setCoupon(userId: string, code: string): Promise<{ code: string }> {
  return (await httpClient.put(`/coupons/${userId}`, { code })).data;
}
