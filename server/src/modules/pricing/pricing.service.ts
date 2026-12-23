import type { RatePlanCode } from '@prisma/client';
import { ApiError } from '../../utils/apiError';
import type { OccupancyConfig, RoomTypeRates } from '../../lib/inventory/inventory.types';

/**
 * v4 §1 — server-side room-charge composition. Rate plans, per-date net rates,
 * occupancy and restrictions all come from CRS (the source of truth); the
 * portal's ONLY pricing responsibility is applying the agency's markup. The
 * customer price is never computed or stored, and a client-supplied price is never
 * trusted — every booking recomputes here.
 *
 *   room charge = Σ per-night net rate + (extra-adult + child + extra-bed) × nights
 *   agency price = room charge total × (1 + markup%)   (D10: single markup on total)
 */

export interface Occupancy {
  adults: number;
  children: number;
  extraBeds: number;
  // v3 §2.2 — ages of the children in the room; when present, drives age-band
  // pricing and overrides `children` as the child count.
  childAges?: number[];
}

// v3 §2.2 — a child age band: inclusive [minAge, maxAge] → per-night charge.
export interface ChildBand {
  minAge: number;
  maxAge: number;
  charge: number;
}

export interface RoomPricingConfig {
  baseOccupancy: number;
  maxAdults: number;
  maxChildren: number;
  maxOccupancy: number;
  extraAdultCharge: number;
  childCharge: number;
  extraBedCharge: number;
  childBands?: ChildBand[];
  singleRate?: number;
}

/**
 * Children older than this are charged at the adult rate (they count toward extra-adult charges,
 * not child charges). They still count as children for the room's occupancy limits.
 */
export const CHILD_RATE_MAX_AGE = 4;

/** v3 §2.2 — per-night charge for one child by age (first matching band; none → free). */
function childCharge(age: number, bands: ChildBand[], flat: number): number {
  if (!bands.length) return flat;
  const band = bands.find((b) => age >= b.minAge && age <= b.maxAge);
  return band ? band.charge : 0;
}

export interface ComposedCharge {
  plan: RatePlanCode;
  nights: number;
  occupancy: { adults: number; children: number; extraBeds: number; baseOccupancy: number; childAges?: number[] };
  perNight: {
    base: number;
    extraAdults: number;
    extraAdultAmount: number;
    childAmount: number;
    extraBedAmount: number;
    total: number;
  };
  roomChargeTotal: number; // pre-markup, across the stay
  markupPct: number;
  agencyPrice: number; // post-markup
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** One line of the price breakdown shown to agencies and agents, at the agency price. */
export interface AgencyPriceLine {
  label: string;
  /** e.g. "₹4,950 × 2 nights" (empty when not per-night). */
  detail: string;
  amount: number;
}

/**
 * The composed charge as agencies see it: every component already includes the agency markup, so
 * the CRS net rate and the markup percentage are never exposed. Lines add up exactly to
 * `agencyPrice`; any rounding difference is absorbed by the room-rate line.
 */
export function agencyPriceLines(c: ComposedCharge): AgencyPriceLine[] {
  const factor = 1 + c.markupPct / 100;
  const units = c.nights > 0 ? c.nights : 1;
  const per = (n: number) => `₹${round2(n * factor).toLocaleString('en-IN')}`;
  const unitLabel = c.nights > 0 ? `${c.nights} night${c.nights === 1 ? '' : 's'}` : 'day use';

  const lines: AgencyPriceLine[] = [
    { label: 'Room rate', detail: `${per(c.perNight.base)} × ${unitLabel}`, amount: round2(c.perNight.base * units * factor) },
  ];
  if (c.perNight.extraAdultAmount > 0) {
    lines.push({
      label: `Extra adult${c.perNight.extraAdults === 1 ? '' : 's'} (${c.perNight.extraAdults})`,
      detail: `${per(c.perNight.extraAdultAmount)} × ${unitLabel}`,
      amount: round2(c.perNight.extraAdultAmount * units * factor),
    });
  }
  if (c.perNight.childAmount > 0) {
    lines.push({ label: 'Children', detail: `${per(c.perNight.childAmount)} × ${unitLabel}`, amount: round2(c.perNight.childAmount * units * factor) });
  }
  if (c.perNight.extraBedAmount > 0) {
    lines.push({
      label: `Extra bed${c.occupancy.extraBeds === 1 ? '' : 's'} (${c.occupancy.extraBeds})`,
      detail: `${per(c.perNight.extraBedAmount)} × ${unitLabel}`,
      amount: round2(c.perNight.extraBedAmount * units * factor),
    });
  }
  const sum = round2(lines.reduce((s, l) => s + l.amount, 0));
  lines[0].amount = round2(lines[0].amount + (c.agencyPrice - sum));
  return lines;
}

/**
 * B2B resale layer — the agent's customer-facing sell price: the agency's buy
 * price plus the agent's own markup. Profit = sellPrice − agencyPrice.
 */
export function applyResaleMarkup(agencyPrice: number, resaleMarkupPct: number): number {
  if (!Number.isFinite(resaleMarkupPct) || resaleMarkupPct < 0) return round2(agencyPrice);
  return round2(agencyPrice * (1 + resaleMarkupPct / 100));
}

const toPricingConfig = (o: OccupancyConfig): RoomPricingConfig => ({
  baseOccupancy: o.baseOccupancy,
  maxAdults: o.maxAdults,
  maxChildren: o.maxChildren,
  maxOccupancy: o.maxOccupancy,
  extraAdultCharge: o.extraAdultCharge,
  childCharge: o.childCharge,
  extraBedCharge: o.extraBedCharge,
  childBands: o.childBands,
  singleRate: o.singleRate,
});

/** Validates occupancy against the room config and computes the per-occupancy extras. */
function computeExtras(cfg: RoomPricingConfig, occ: Occupancy) {
  const childAges = occ.childAges;
  const children = childAges ? childAges.length : occ.children;
  if (occ.adults < 1) throw ApiError.badRequest('At least one adult is required');
  if (occ.extraBeds < 0 || children < 0) throw ApiError.badRequest('Invalid occupancy');
  if (childAges && childAges.some((a) => a < 0 || a > 17)) throw ApiError.badRequest('Child ages must be between 0 and 17');
  if (occ.adults > cfg.maxAdults) throw ApiError.badRequest(`This room allows at most ${cfg.maxAdults} adults`);
  if (children > cfg.maxChildren) throw ApiError.badRequest(`This room allows at most ${cfg.maxChildren} children`);
  if (occ.adults + children + occ.extraBeds > cfg.maxOccupancy) {
    throw ApiError.badRequest(`This room's maximum occupancy is ${cfg.maxOccupancy}`);
  }
  const bands = cfg.childBands ?? [];
  // Children above CHILD_RATE_MAX_AGE pay as adults. Without ages we can't tell, so all count as children.
  const youngChildAges = childAges ? childAges.filter((a) => a <= CHILD_RATE_MAX_AGE) : undefined;
  const childrenAsAdults = childAges ? childAges.length - youngChildAges!.length : 0;
  const extraAdults = Math.max(0, occ.adults + childrenAsAdults - cfg.baseOccupancy);
  const extraAdultAmount = round2(extraAdults * cfg.extraAdultCharge);
  const childAmount = youngChildAges
    ? round2(youngChildAges.reduce((sum, age) => sum + childCharge(age, bands, cfg.childCharge), 0))
    : round2(children * cfg.childCharge);
  const extraBedAmount = round2(occ.extraBeds * cfg.extraBedCharge);
  return { children, extraAdults, extraAdultAmount, childAmount, extraBedAmount, perNightExtras: round2(extraAdultAmount + childAmount + extraBedAmount) };
}

/**
 * Compose a charge from CRS per-night net rates. Base varies by date; the
 * occupancy extras are per-night flat. Markup is applied once on the stay total.
 */
export function composeFromNightly(
  nightlyRates: number[],
  plan: RatePlanCode,
  cfg: RoomPricingConfig,
  occ: Occupancy,
  markupPct: number,
): ComposedCharge {
  const nights = nightlyRates.length;
  if (nights <= 0) throw ApiError.badRequest('Check-out must be after check-in');

  const e = computeExtras(cfg, occ);
  // A lone adult pays the single tariff where the source has one.
  const single = occ.adults === 1 && e.children === 0 ? cfg.singleRate : undefined;
  const baseSum = round2(nightlyRates.reduce((s, r) => s + (single ?? r), 0));
  const roomChargeTotal = round2(baseSum + e.perNightExtras * nights);
  const avgBase = round2(baseSum / nights);
  const agencyPrice = round2(roomChargeTotal * (1 + markupPct / 100));

  return {
    plan,
    nights,
    occupancy: { adults: occ.adults, children: e.children, extraBeds: occ.extraBeds, baseOccupancy: cfg.baseOccupancy, childAges: occ.childAges },
    perNight: { base: avgBase, extraAdults: e.extraAdults, extraAdultAmount: e.extraAdultAmount, childAmount: e.childAmount, extraBedAmount: e.extraBedAmount, total: round2(avgBase + e.perNightExtras) },
    roomChargeTotal,
    markupPct,
    agencyPrice,
  };
}

/** What an agency's commercial configuration says about its prices. */
export interface AgencyTerms {
  tier: string;
  markupPct: number;
}

/**
 * The rates an agency is priced from. Where the source sets a final price per tier, that price
 * replaces the net rate and no markup is added; otherwise the agency's markup applies. Null when the
 * source prices by tier but not for this agency's tier: such a room must not be sold at a guess.
 * With a sales person's coupon code the room is priced as typed, without what agents pay on top.
 */
export function ratesForAgency(rates: RoomTypeRates, terms: AgencyTerms, { coupon = false }: { coupon?: boolean } = {}): { rates: RoomTypeRates; markupPct: number } | null {
  const nights = rates.ratePlans.flatMap((p) => p.dailyRates);
  if (!nights.some((d) => d.tierRates)) return { rates, markupPct: terms.markupPct };
  const tier = terms.tier.toUpperCase();
  if (nights.some((d) => d.tierRates?.[tier] === undefined)) return null;
  return {
    rates: {
      ...rates,
      ratePlans: rates.ratePlans.map((p) => ({ ...p, dailyRates: p.dailyRates.map((d) => ({ ...d, rate: (coupon && d.typedTierRates?.[tier]) || d.tierRates![tier] })) })),
    },
    markupPct: 0,
  };
}

const nightlyFor = (rates: RoomTypeRates, plan: RatePlanCode): number[] | null => {
  const rp = rates.ratePlans.find((p) => p.plan === plan);
  return rp ? rp.dailyRates.map((d) => d.rate) : null;
};

/** Price one plan for a room from CRS rates (booking commit). Throws if the plan/occupancy is invalid. */
export function priceRoomFromAxis(rates: RoomTypeRates, plan: RatePlanCode, occupancy: Occupancy, markupPct: number): ComposedCharge {
  const nightly = nightlyFor(rates, plan);
  if (!nightly) throw ApiError.badRequest(`Rate plan ${plan} is not available for these dates`);
  return composeFromNightly(nightly, plan, toPricingConfig(rates.occupancy), occupancy, markupPct);
}

/** Price every available plan for a room from CRS rates (search view). Invalid plans/occupancy are skipped. */
export function pricePlansFromAxis(rates: RoomTypeRates, occupancy: Occupancy, markupPct: number): ComposedCharge[] {
  const out: ComposedCharge[] = [];
  for (const rp of rates.ratePlans) {
    try {
      out.push(composeFromNightly(rp.dailyRates.map((d) => d.rate), rp.plan, toPricingConfig(rates.occupancy), occupancy, markupPct));
    } catch {
      // occupancy invalid for this room/plan → skip
    }
  }
  return out.sort((a, b) => a.agencyPrice - b.agencyPrice);
}

/**
 * v4 §1 — price a same-day DAY_USE booking from the CRS day-use rate. A single
 * use charge (not per-night); occupancy extras apply once. `nights` is 0. Day-use is
 * plan-agnostic (recorded as EP) — meal plans don't apply to a same-day slot.
 */
export function priceDayUseFromAxis(rates: RoomTypeRates, occupancy: Occupancy, markupPct: number): ComposedCharge {
  if (!rates.dayUse?.available) throw ApiError.badRequest('Day-use is not available for this room on the selected date');
  const cfg = toPricingConfig(rates.occupancy);
  const e = computeExtras(cfg, occupancy);
  const base = round2(rates.dayUse.ratePerUse);
  const roomChargeTotal = round2(base + e.perNightExtras);
  const agencyPrice = round2(roomChargeTotal * (1 + markupPct / 100));
  return {
    plan: 'EP',
    nights: 0,
    occupancy: { adults: occupancy.adults, children: e.children, extraBeds: occupancy.extraBeds, baseOccupancy: cfg.baseOccupancy, childAges: occupancy.childAges },
    perNight: { base, extraAdults: e.extraAdults, extraAdultAmount: e.extraAdultAmount, childAmount: e.childAmount, extraBedAmount: e.extraBedAmount, total: roomChargeTotal },
    roomChargeTotal,
    markupPct,
    agencyPrice,
  };
}
