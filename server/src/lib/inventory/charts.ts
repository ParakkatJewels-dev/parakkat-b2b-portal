import { ApiError } from '../../utils/apiError';
import type { Resort } from './inventory.types';
import { MUNNAR_RESORT, MUNNAR_ROOMS, type ChartRoom } from './munnarRateChart';
import { roomKey } from './munnarRooms';
import { withAdditions, type RoomAdditions } from './roomAdditions';
import { RIVERESCAPE_RESORT, RIVERESCAPE_ROOMS, RIVERESCAPE_ROOM_PREFIX } from './riverescapeRateChart';

/** A property with its rate chart. Room keys and room type ids are unique across all properties. */
export interface PropertyChart {
  resort: Resort;
  rooms: ChartRoom[];
  /** Put before the room numbers to make their keys. Empty for Munnar, whose keys are the numbers in the reservation sheet. */
  roomPrefix: string;
  /** Put before the id of an added room type. */
  typePrefix: string;
}

export const CHARTS: PropertyChart[] = [
  { resort: MUNNAR_RESORT, rooms: MUNNAR_ROOMS, roomPrefix: '', typePrefix: '' },
  { resort: RIVERESCAPE_RESORT, rooms: RIVERESCAPE_ROOMS, roomPrefix: RIVERESCAPE_ROOM_PREFIX, typePrefix: 'riverescape-' },
];

export const findChart = (resortId: string): PropertyChart | undefined => CHARTS.find((c) => c.resort.id === resortId);

export function chartOf(resortId: string): PropertyChart {
  const chart = findChart(resortId);
  if (!chart) throw ApiError.notFound('Property not found');
  return chart;
}

/** The chart's room types with those added in this portal. */
export const roomsOf = (chart: PropertyChart, additions: RoomAdditions): ChartRoom[] => withAdditions(chart.rooms, additions, chart.resort.id);

/** The key of a room number of this property, however it was typed; empty when it is not a number. */
export const keyIn = ({ roomPrefix }: PropertyChart, code: string): string => (roomKey(code) ? roomKey(roomPrefix + code.trim()) : '');
