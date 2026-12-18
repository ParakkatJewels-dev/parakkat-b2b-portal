import { httpClient } from './httpClient';
import type { CatalogImage } from './catalogImages.api';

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
  baseRatePerNight: number;
  dayUseRate: number | null;
  details?: CatalogRoomDetails;
  /** Photos added in this portal, cover first. */
  images: CatalogImage[];
}
export interface CatalogResort {
  id: string;
  name: string;
  location: string;
  roomCount: number;
  images: CatalogImage[];
  rooms: CatalogRoom[];
}

export async function getAdminCatalog(): Promise<{ resorts: CatalogResort[] }> {
  return (await httpClient.get('/catalog/admin/overview')).data;
}
