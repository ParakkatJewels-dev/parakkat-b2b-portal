import { env } from '../../config/env';
import { MockInventoryClient } from './mockInventory';
import { HotsoftInventoryClient } from './hotsoftInventory';
import { RateChartInventoryClient } from './rateChartInventory';
import { loadRoomAdditions } from './roomAdditions';
import { loadSeasonPlan } from './seasonPlan';
import type { InventoryClient } from './inventory.types';

export type {
  InventoryClient,
  AvailabilityQuery,
  CreateReservationInput,
  CreateReservationResult,
  DayUseOption,
  OccupancyConfig,
  RateCard,
  RatePlan,
  RatePlanCode,
  RatesQuery,
  ReservationRoom,
  Resort,
  Restrictions,
  RoomSourceDetails,
  RoomTypeAvailability,
  RoomTypeRates,
  RoomFacts,
  RoomUnit,
  StayType,
} from './inventory.types';

let instance: InventoryClient | undefined;

/**
 * Hotel inventory source. `mock` is the in-memory dev catalogue; `hotsoft` reads properties,
 * rooms, tariffs and live availability from HotSoft (read-only, booking blocked); `ratechart` is the
 * resort's own rate charts (prices only, booking blocked); `crs` will be
 * the hotel's CRS once its API documentation arrives (docs/CRS-API-REQUIREMENTS.md
 * is the request we sent them). Selecting `crs` before the client exists fails
 * loudly here rather than pretending to work.
 */
export function getInventoryClient(): InventoryClient {
  if (!instance) {
    if (env.INVENTORY_PROVIDER === 'crs') {
      throw new Error(
        'INVENTORY_PROVIDER=crs — the CRS inventory client is not implemented yet (waiting on CRS API docs); use INVENTORY_PROVIDER=mock',
      );
    }
    if (env.INVENTORY_PROVIDER === 'hotsoft') {
      if (!env.HOTSOFT_BASE_URL || !env.HOTSOFT_API_KEY) {
        throw new Error('INVENTORY_PROVIDER=hotsoft needs HOTSOFT_BASE_URL and HOTSOFT_API_KEY in server/.env');
      }
      instance = new HotsoftInventoryClient({
        baseUrl: env.HOTSOFT_BASE_URL,
        apiKey: env.HOTSOFT_API_KEY,
        timeoutMs: env.HOTSOFT_TIMEOUT_MS,
        cacheTtlMs: env.AVAILABILITY_CACHE_TTL_SECONDS * 1000,
      });
    } else if (env.INVENTORY_PROVIDER === 'ratechart') {
      instance = new RateChartInventoryClient(loadRoomAdditions, loadSeasonPlan);
    } else {
      instance = new MockInventoryClient();
    }
  }
  return instance;
}
