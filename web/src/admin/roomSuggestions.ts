import type { RoomStatus, TierQuote } from '../api/pricing.api';

/** The fullest room when guests are spread evenly over the rooms: every other room costs the same or less. */
export function guestsPerRoom(adults: number, children: number, rooms: number): { adults: number; children: number } {
  const all = Math.ceil((adults + children) / rooms);
  const adultsHere = Math.min(Math.ceil(adults / rooms), all);
  return { adults: adultsHere, children: all - adultsHere };
}

/** Lowest and highest total for the stay; null means no limit on that side. */
export interface PriceRange {
  from: number | null;
  to: number | null;
}

export interface Budget extends PriceRange {
  /** Set when separate ranges were picked: a total must be in one of them. `from` and `to` are then the outer limits. */
  ranges?: PriceRange[];
}

/** One budget out of the picked ranges. Ranges that touch or overlap become one. */
export function budgetOf(picks: PriceRange[]): Budget {
  const merged: PriceRange[] = [];
  for (const range of [...picks].sort((a, b) => (a.from ?? 0) - (b.from ?? 0))) {
    const last = merged.at(-1);
    if (!last || (last.to != null && (range.from ?? 0) > last.to)) merged.push({ ...range });
    else if (last.to != null) last.to = range.to == null ? null : Math.max(last.to, range.to);
  }
  if (merged.length === 0) return { from: null, to: null };
  return { from: merged[0].from, to: merged[merged.length - 1].to, ...(merged.length > 1 && { ranges: merged }) };
}

/** How far a total is outside the budget: negative below it, positive above it, 0 inside. */
export function outsideBudget(total: number, { from, to, ranges }: Budget): number {
  if (ranges) return ranges.map((range) => outsideBudget(total, range)).reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a));
  if (from != null && total < from) return total - from;
  return to != null && total > to ? total - to : 0;
}

export interface Suggestion {
  roomTypeId: string;
  name: string;
  maxGuests: number;
  /** All rooms for the whole stay, with GST: the Pricing page's prices added up. */
  total: number;
  /** Rooms free on every night of the stay; null when the sheet does not say. */
  free: number | null;
}

/** Rooms of each type that are free on every night. A type the sheet does not list is absent. */
function freeRooms(status: RoomStatus | undefined): Map<string, number> {
  const free = new Map<string, number>();
  for (const room of (status?.categories ?? []).flatMap((c) => c.rooms)) {
    if (!room.roomTypeId) continue;
    free.set(room.roomTypeId, (free.get(room.roomTypeId) ?? 0) + (room.nights.every((n) => n === 'free') ? 1 : 0));
  }
  return free;
}

/**
 * Room types for a stay, split by budget. The best room the budget can buy comes first, and rooms known
 * to be free come before those the sheet says nothing about.
 */
export function suggestRooms(
  quotes: TierQuote[],
  status: RoomStatus | undefined,
  { tier, rooms, budget }: { tier: string; rooms: number; budget: Budget },
): { inBudget: Suggestion[]; nearest: Suggestion[]; full: Suggestion[] } {
  const free = freeRooms(status);
  const all = quotes.flatMap((q): Suggestion[] => {
    const price = q.tiers[tier];
    if (!price) return [];
    return [{ roomTypeId: q.roomTypeId, name: q.roomTypeName, maxGuests: q.maxOccupancy, total: price.total * rooms, free: free.get(q.roomTypeId) ?? null }];
  });
  const fits = (s: Suggestion) => outsideBudget(s.total, budget) === 0;
  const open = all.filter((s) => s.free == null || s.free >= rooms);
  const unknownLast = (a: Suggestion, b: Suggestion) => Number(a.free == null) - Number(b.free == null);
  return {
    inBudget: open.filter(fits).sort((a, b) => unknownLast(a, b) || b.total - a.total),
    /** Outside the budget, closest to it first. */
    nearest: open.filter((s) => !fits(s)).sort((a, b) => Math.abs(outsideBudget(a.total, budget)) - Math.abs(outsideBudget(b.total, budget))),
    full: all.filter((s) => fits(s) && !open.includes(s)).sort((a, b) => b.total - a.total),
  };
}

/**
 * Up to six price ranges that split the given totals into groups of about the same size, with round
 * amounts. Every total is in exactly one group; the first has no lowest amount and the last no highest.
 * When there is only one price, the single range has both.
 */
export function suggestBudgets(totals: number[]): { budget: PriceRange; count: number }[] {
  const sorted = [...totals].sort((a, b) => a - b);
  if (sorted.length === 0) return [];
  const highest = sorted[sorted.length - 1];
  const step = highest > 50_000 ? 5000 : highest > 10_000 ? 1000 : 500;
  if (sorted[0] === highest) {
    const from = Math.floor(highest / step) * step;
    return [{ budget: { from, to: from + step }, count: sorted.length }];
  }
  const edges = [1, 2, 3, 4, 5].map((q) => {
    let edge = Math.ceil(sorted[Math.ceil((sorted.length * q) / 6) - 1] / step) * step;
    while (sorted.includes(edge)) edge += step; // a total on the edge would count in two groups
    return edge;
  });
  const limits = [...new Set(edges)].filter((edge) => edge < highest);
  return [null, ...limits]
    .map((from, i): PriceRange => ({ from, to: limits[i] ?? null }))
    .map((budget) => ({ budget, count: sorted.filter((total) => outsideBudget(total, budget) === 0).length }))
    .filter((s) => s.count > 0 && (s.budget.from != null || s.budget.to != null));
}
