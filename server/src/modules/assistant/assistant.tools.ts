import { betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod/v4';
import { MUNNAR_RESORT } from '../../lib/inventory/munnarRateChart';
import { RIVERESCAPE_RESORT } from '../../lib/inventory/riverescapeRateChart';
import { getRateCard, quoteByTier } from '../catalog/catalog.service';
import { freeByType, getRoomStatus } from '../catalog/roomStatus.service';
import { answer, date } from './assistant.answer';
import { businessTools } from './assistant.business';

const property = z.enum([MUNNAR_RESORT.id, RIVERESCAPE_RESORT.id]).default(MUNNAR_RESORT.id).describe(`The property: ${MUNNAR_RESORT.id}, unless Riverescape is asked about`);

const stay = { checkIn: date.describe('First night, YYYY-MM-DD'), checkOut: date.describe('Day of leaving, YYYY-MM-DD') };

/** Says what is wrong with a stay, or null. The sheet is read per month, so long stays are refused. */
export function stayProblem(checkIn: string, checkOut: string): string | null {
  const nights = (Date.parse(checkOut) - Date.parse(checkIn)) / 86_400_000;
  return nights >= 1 && nights <= 31 ? null : 'The stay must be 1 to 31 nights, with check-out after check-in.';
}

/**
 * Everything the assistant can do. All of it only reads, and none of it returns names or
 * contact details of guests or agents: what a tool returns is sent to the AI provider.
 */
export const assistantTools = [
  betaZodTool({
    name: 'get_price_list',
    description:
      'The price list of one season: every room type with its guest limit and its price for one night, by agency tier (A, B, C), for Sunday to Thursday nights and for Friday and Saturday nights. Also gives the season names and dates. Use it for questions about prices that are not about one stay.',
    inputSchema: z.object({
      property,
      date: date.describe('Any date in the season that is asked about, YYYY-MM-DD'),
    }),
    run: ({ property: resortId, date: day }) =>
      answer(async () => {
        const { rateCard } = await getRateCard(resortId, day);
        if (!rateCard) return { problem: 'This portal has no season price list.' };
        return {
          season: rateCard.season,
          seasons: rateCard.seasons,
          rooms: rateCard.rooms.map((r) => ({ name: r.roomTypeName, maxGuests: r.guestsText ?? r.maxGuests, prices: r.prices[rateCard.season] ?? 'no price' })),
        };
      }),
  }),
  betaZodTool({
    name: 'find_rooms',
    description:
      'Room types that can take a group for a stay, with the total price of all rooms and nights by agency tier (A, B, C), and how many rooms of the type are free on every night. freeRooms is null when that is not known. Use it for questions about a stay, a budget or a number of guests.',
    inputSchema: z.object({
      property,
      ...stay,
      adults: z.number().int().min(1).max(60),
      children: z.number().int().min(0).max(60),
      rooms: z.number().int().min(1).max(60).describe('How many rooms the group takes. Use 1 unless told otherwise.'),
    }),
    run: ({ property: resortId, checkIn, checkOut, adults, children, rooms }) =>
      answer(async () => {
        // The fullest room when guests are spread evenly, as on the Quick Booking page.
        const guests = Math.ceil((adults + children) / rooms);
        const adultsHere = Math.min(Math.ceil(adults / rooms), guests);
        const problem = stayProblem(checkIn, checkOut) ?? (rooms > adults ? 'Every room needs an adult.' : guests > 20 ? 'Too many guests for one room.' : null);
        if (problem) return { problem };
        const [quotes, free] = await Promise.all([
          quoteByTier({ resortId, checkIn, checkOut, guests, adults: adultsHere, children: guests - adultsHere }),
          getRoomStatus(checkIn, checkOut).then(freeByType, () => null),
        ]);
        return {
          freeRoomsKnown: free !== null,
          roomTypes: quotes.map((q) => ({
            name: q.roomTypeName,
            maxGuestsPerRoom: q.maxOccupancy,
            totalByTier: Object.fromEntries(Object.entries(q.tiers).map(([tier, p]) => [tier, p.total * rooms])),
            freeRooms: free?.get(q.roomTypeId) ?? null,
          })),
        };
      }),
  }),
  betaZodTool({
    name: 'get_free_room_numbers',
    description: 'Munnar only. The numbers of the rooms that the reservation sheet shows free on every night of a stay, by room type, and how many rooms of the type the sheet has. Use it when room numbers are asked for, or how full the property is.',
    inputSchema: z.object(stay),
    run: ({ checkIn, checkOut }) =>
      answer(async () => {
        const problem = stayProblem(checkIn, checkOut);
        if (problem) return { problem };
        const status = await getRoomStatus(checkIn, checkOut);
        return {
          readAt: status.readAt,
          roomTypes: status.categories.map((c) => ({
            name: c.name,
            rooms: c.rooms.length,
            free: c.rooms.filter((r) => r.nights.every((n) => n === 'free')).map((r) => r.code),
          })),
        };
      }),
  }),
  ...businessTools,
];
