import { budgetOf, type Budget, type PriceRange } from '../admin/roomSuggestions';
import { inr } from '../components/ui/kit';

// Words for a stay and a budget, used by both booking searches.
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const nightsOf = (s: { checkIn: string; checkOut: string }) => Math.round((Date.parse(s.checkOut) - Date.parse(s.checkIn)) / 86_400_000);
export const shortDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const weekday = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });

export const budgetText = ({ from, to, ranges }: Budget): string =>
  ranges ? ranges.map(budgetText).join(' or ') : from != null && to != null ? `between ${inr(from)} and ${inr(to)}` : to != null ? `up to ${inr(to)}` : from != null ? `from ${inr(from)}` : 'for this stay';

export const hintClass = 'text-sm font-normal text-[var(--muted)]';

/** The budget as it is entered: ranges that are ticked, or amounts that are typed. */
export interface BudgetChoice {
  picks: PriceRange[];
  min: string;
  max: string;
}
export const NO_BUDGET: BudgetChoice = { picks: [], min: '', max: '' };

export const toBudget = ({ picks, min, max }: BudgetChoice): Budget => (picks.length > 0 ? budgetOf(picks) : { from: Number(min) || null, to: max ? Number(max) : null });

/** What is wrong with a typed budget, or an empty text. */
export function budgetProblem({ from, to }: Budget): string {
  if (to === 0) return 'Enter a Max amount above 0, or leave it empty.';
  return from != null && to != null && from > to ? 'The Min amount is higher than the Max amount.' : '';
}

/** The stay in a link, such as the one from a room's availability check. */
export function stayInLink(params: URLSearchParams): { checkIn: string; checkOut: string } | null {
  const [checkIn, checkOut] = [params.get('checkIn') ?? '', params.get('checkOut') ?? ''];
  const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
  return isDate(checkIn) && isDate(checkOut) && checkOut > checkIn ? { checkIn, checkOut } : null;
}

/** "Room 1001", or "Annex 1". */
export const roomName = (code: string) => (/^annex/i.test(code) ? code : `Room ${code}`);

/** One room type of one property, as a single value. */
export const roomKey = (resortId: string, roomTypeId: string) => `${resortId}::${roomTypeId}`;
