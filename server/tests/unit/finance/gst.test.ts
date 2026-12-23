import { describe, expect, it } from 'vitest';
import { computeGst, pricesIncludeGst } from '../../../src/modules/finance/gst';

const withGst = (total: number, nights = 1) =>
  computeGst({ taxableValue: total, nights, resortId: 'parakkat-munnar', recipientGstin: null, priceIncludesGst: true });

describe('prices that include GST', () => {
  it('applies to both properties', () => {
    expect(pricesIncludeGst('parakkat-munnar')).toBe(true);
    expect(pricesIncludeGst('parakkat-riverescape')).toBe(true);
    expect(pricesIncludeGst('somewhere-else')).toBe(false);
  });

  it.each([
    [5600, 1, 5],
    [22900, 2, 18],
    [8000, 1, 18],
    [7875, 1, 5],
    [900, 1, 0],
  ])('%d for %d night(s) stays the total, at %d%%', (total, nights, rate) => {
    const g = withGst(total, nights);
    expect(g.gstRate).toBe(rate);
    expect(g.invoiceTotal).toBe(total);
    expect(g.taxableValue + g.cgst + g.sgst + g.igst).toBeCloseTo(total, 2);
  });

  it('adds GST on top when the price does not include it', () => {
    const g = computeGst({ taxableValue: 5000, nights: 1, resortId: 'parakkat-munnar', recipientGstin: null });
    expect(g.invoiceTotal).toBe(5250);
  });
});
