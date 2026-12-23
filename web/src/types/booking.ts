export type BookingState =
  | 'DRAFT'
  | 'AWAITING_PAYMENT'
  | 'CONFIRMED_ON_CREDIT'
  | 'PAID'
  | 'CONFIRMED'
  | 'COMMITTED'
  | 'COMMIT_FAILED'
  | 'CANCELLED'
  | 'EXPIRED';

/** A Google Maps link and the name it is shown with. */
export interface PropertyMap {
  label: string;
  url: string;
}

export interface Resort {
  id: string;
  name: string;
  location: string;
  /** What the resort wrote about itself; empty until then. */
  description?: string;
  features?: string[];
  map?: PropertyMap;
  /** The property's own photos, cover first. */
  images?: { id: string; url: string }[];
  videos?: { id: string; url: string }[];
}

export type RatePlan = 'EP' | 'CP' | 'MAP' | 'AP';

export interface PriceLine {
  label: string;
  detail: string;
  amount: number;
}

export interface PlanPrice {
  plan: RatePlan;
  pricePerNight: number;
  priceTotal: number;
  /** How priceTotal is made up, at agency prices. */
  lines: PriceLine[];
  /** GST of priceTotal: part of it when `included` (the price chart includes GST), else added by the invoice. */
  gst: { rate: number; amount: number; totalWithGst: number; included?: boolean };
  /** The same plan with a sales person's coupon code: the typed price, without the 5% on top. */
  withCoupon?: { priceTotal: number; gstAmount: number; totalWithGst: number };
}

/** What guests ask about a room. Each is absent when it is not known. */
export interface RoomFacts {
  ac?: boolean;
  /** What is seen from it: "Valley view". */
  view?: string;
  /** Whether guests may bring a pet. */
  pets?: boolean;
}

export interface FreeRoom extends RoomFacts {
  key: string;
  /** The room number as the resort writes it. */
  code: string;
  images: string[];
  videos?: string[];
}

export interface PricedRoomType {
  roomTypeId: string;
  roomTypeName: string;
  maxOccupancy: number;
  maxAdults?: number;
  maxChildren?: number;
  availableCount: number;
  /** Set when nobody can say how many are free: `availableCount` is then how many rooms exist. */
  availabilityUnknown?: boolean;
  /** The free rooms themselves, when they are known by number. Photos cover first. */
  freeRooms?: FreeRoom[];
  nights: number;
  plans: PlanPrice[];
  // Back-compat: cheapest plan.
  agencyPricePerNight: number;
  agencyPriceTotal: number;
}

export interface Booking {
  id: string;
  groupId?: string | null;
  resortName: string;
  roomTypeName: string;
  ratePlan?: RatePlan;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  agencyPrice: string;
  // B2B resale layer — agent's markup snapshot and customer-facing sell price
  // (null on bookings made before the feature existed).
  resaleMarkupPct?: string | null;
  sellPrice?: string | null;
  paymentMode: 'PREPAY' | 'CREDIT';
  state: BookingState;
  holdExpiresAt: string | null;
  crsBookingRef: string | null;
  createdAt: string;
  // v3 §8 — guest data (ID masked: only last-4 retained).
  leadGuestName?: string | null;
  leadGuestPhone?: string | null;
  leadGuestEmail?: string | null;
  specialRequests?: string | null;
  guestIdType?: string | null;
  guestIdLast4?: string | null;
}
