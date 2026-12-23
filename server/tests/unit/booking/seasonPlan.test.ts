import { describe, expect, it } from 'vitest';
import { MUNNAR_RESORT, MUNNAR_ROOMS } from '../../../src/lib/inventory/munnarRateChart';
import { noAdditions } from '../../../src/lib/inventory/roomAdditions';
import { RateChartInventoryClient, withAdded } from '../../../src/lib/inventory/rateChartInventory';
import { calendarFrom, nightPrices, noPlan, pricesIn, seasonOf } from '../../../src/lib/inventory/seasonPlan';
import { addDatesTo, editSeasonIn, removeSeasonFrom, setPricesIn, withoutRoomType } from '../../../src/modules/catalog/seasonPlan.service';

const today = '2026-12-19';
const classic = MUNNAR_ROOMS.find((r) => r.id === 'classic-room')!;
const christmas = () => addDatesTo(noPlan(), { from: '2026-12-24', to: '2026-12-26', season: { name: 'Christmas', base: 'PEAK', changePct: 10 } }, today);
const own = { weekday: { A: 9000, B: 9100, C: 9200 }, weekend: { A: 9500, B: 9600, C: 9700 } };

describe('season plan', () => {
  it('puts added dates on top of the calendar, for those nights only', () => {
    const plan = christmas();
    const { id } = plan.seasons[0];
    expect(['2026-12-23', '2026-12-24', '2026-12-26', '2026-12-27', '2027-12-24'].map((d) => seasonOf(d, plan))).toEqual(['PEAK', id, id, 'PEAK', 'PEAK']);
    expect(calendarFrom(today, plan).slice(0, 4).map((c) => [c.seasonId, c.from, c.to])).toEqual([
      ['SEASON', '2026-09-01', '2026-12-19'],
      ['PEAK', '2026-12-20', '2026-12-23'],
      [id, '2026-12-24', '2026-12-26'],
      ['PEAK', '2026-12-27', '2027-01-04'],
    ]);
  });

  it('prices an added season from its base, to the nearest 100', () => {
    const plan = christmas();
    const peak = classic.prices.PEAK!.weekday.A;
    expect(nightPrices(classic, '2026-12-24', plan)!.A).toBe(Math.round((peak * 1.1) / 100) * 100);
  });

  it('uses prices set by hand, also for seasons based on them, and can go back', () => {
    const plan = setPricesIn(christmas(), { seasonId: 'PEAK', roomTypeId: classic.id, prices: own });
    expect(nightPrices(classic, '2026-12-20', plan)).toEqual(own.weekday);
    expect(pricesIn(classic, plan.seasons[0].id, plan)!.weekday.A).toBe(9900);
    const back = setPricesIn(plan, { seasonId: 'PEAK', roomTypeId: classic.id, prices: null });
    expect(nightPrices(classic, '2026-12-20', back)).toEqual(classic.prices.PEAK!.weekday);
    expect(withoutRoomType(plan, classic.id).prices).toEqual({ PEAK: {} });
  });

  it('moves nights out of one season into another, and back', () => {
    const was = [{ from: '2027-01-05', to: '2027-01-31' }];
    const short = editSeasonIn(noPlan(), 'SEASON', { was, dates: [{ from: '2027-01-05', to: '2027-01-20' }], restSeasonId: 'OFF' }, today);
    expect(short.dates).toEqual([{ seasonId: 'OFF', from: '2027-01-21', to: '2027-01-31' }]);
    // They join the Off-season dates after them, and other years stay as they are.
    expect(calendarFrom(today, short)).toContainEqual({ seasonId: 'OFF', from: '2027-01-21', to: '2027-03-31', note: undefined });
    expect(seasonOf('2028-01-25', short)).toBe('SEASON');
    expect(editSeasonIn(short, 'SEASON', { was: [{ from: '2027-01-05', to: '2027-01-20' }], dates: was }, today)).toEqual(noPlan());
    expect(() => editSeasonIn(noPlan(), 'SEASON', { was, dates: [{ from: '2027-01-05', to: '2027-01-20' }] }, today)).toThrow(/take out/);
  });

  it('takes nights from other seasons when dates are made longer, and keeps Onam apart', () => {
    const plan = editSeasonIn(noPlan(), 'SEASON', { was: [{ from: '2027-08-21', to: '2027-08-31' }], dates: [{ from: '2027-08-15', to: '2027-08-31' }] }, today);
    const season = calendarFrom(today, plan).filter((c) => c.seasonId === 'SEASON');
    expect(season.at(-1)).toMatchObject({ from: '2027-08-15', to: '2027-08-31', note: 'Onam' });
  });

  it('leaves nights alone that were moved since the page was opened', () => {
    const plan = christmas();
    const edited = editSeasonIn(plan, 'PEAK', { was: [{ from: '2026-12-20', to: '2027-01-04' }], dates: [{ from: '2026-12-27', to: '2027-01-04' }], restSeasonId: 'SEASON' }, today);
    expect(['2026-12-20', '2026-12-24', '2026-12-27'].map((d) => seasonOf(d, edited))).toEqual(['SEASON', plan.seasons[0].id, 'PEAK']);
  });

  it('changes the name and price rule of an added season only', () => {
    const plan = christmas();
    const { id } = plan.seasons[0];
    const same = { was: [], dates: [{ from: '2026-12-24', to: '2026-12-26' }] };
    const details = { name: 'Christmas', base: 'SEASON' as const, changePct: 0 };
    expect(nightPrices(classic, '2026-12-24', editSeasonIn(plan, id, { ...same, details }, today))).toEqual(classic.prices.SEASON!.weekday);
    expect(() => editSeasonIn(plan, 'PEAK', { ...same, details }, today)).toThrow(/Only a season/);
    expect(() => editSeasonIn(plan, id, { ...same, details: { ...details, name: 'Season' } }, today)).toThrow(/already a season/);
  });

  it('reads overlapping dates saved earlier, where the last one counts', () => {
    const saved = { ...noPlan(), dates: [{ id: 'a', seasonId: 'OFF', from: '2026-12-24', to: '2026-12-28' }, { id: 'b', seasonId: 'SEASON', from: '2026-12-26', to: '2026-12-26' }] };
    expect(seasonOf('2026-12-26', saved)).toBe('SEASON');
    expect(addDatesTo(saved, { from: '2026-12-28', to: '2026-12-28', season: { id: 'PEAK' } }, today).dates.map((d) => [d.seasonId, d.from, d.to])).toEqual([
      ['OFF', '2026-12-24', '2026-12-25'], ['SEASON', '2026-12-26', '2026-12-26'], ['OFF', '2026-12-27', '2026-12-27'],
    ]);
  });

  it('deletes an added season with its dates and prices', () => {
    const plan = christmas();
    const { id } = plan.seasons[0];
    expect(removeSeasonFrom(setPricesIn(plan, { seasonId: id, roomTypeId: classic.id, prices: own }), id)).toEqual(noPlan());
    expect(() => removeSeasonFrom(plan, 'PEAK')).toThrow();
  });

  it('refuses wrong dates, names that are taken and unknown seasons', () => {
    const add = (from: string, to: string, season: Parameters<typeof addDatesTo>[1]['season'] = { id: 'PEAK' }) => () => addDatesTo(noPlan(), { from, to, season }, today);
    expect(add('2026-12-26', '2026-12-25')).toThrow(/before the first/);
    expect(add('2026-12-01', '2026-12-18')).toThrow(/already over/);
    expect(add('2027-01-01', '2028-06-01')).toThrow(/one year/);
    expect(add('2035-01-01', '2035-01-02')).toThrow(/three years/);
    expect(add('2027-01-01', '2027-01-02', { id: 'nope' })).toThrow(/not found/);
    expect(add('2027-01-01', '2027-01-02', { name: 'peak season', base: 'OFF', changePct: 0 })).toThrow(/already a season/);
  });

  it('gives the last dates of a year in full, also in a leap year', () => {
    for (const day of ['2028-02-10', '2027-02-10', '2026-12-25']) {
      const list = calendarFrom(day);
      expect(list).toHaveLength(8);
      expect(list.filter((c) => c.from.endsWith('01-05')).every((c) => c.to.endsWith('01-31'))).toBe(true);
    }
  });

  it('is used for stays, across a season change', async () => {
    const plan = christmas();
    const client = new RateChartInventoryClient(async () => noAdditions(), async () => plan);
    const rates = (await client.getRoomTypeRates({ resortId: MUNNAR_RESORT.id, roomTypeId: classic.id, checkIn: '2026-12-23', checkOut: '2026-12-25' }))!;
    expect(rates.ratePlans[0].dailyRates.map((d) => d.rate)).toEqual([withAdded(nightPrices(classic, '2026-12-23')!.A), withAdded(nightPrices(classic, '2026-12-24', plan)!.A)]);
    const card = (await client.getRateCard(MUNNAR_RESORT.id, '2026-12-24'))!;
    expect(card.seasons.at(-1)).toMatchObject({ name: 'Christmas', dates: [['2026-12-24', '2026-12-26']] });
    expect(card.season).toBe(plan.seasons[0].id);
  });
});
