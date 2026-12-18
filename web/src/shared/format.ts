/**
 * Utility to format backend payment terms string into client-friendly labels.
 * E.g., "net 7" -> "7 Days Pay Later", "prepaid" -> "Prepaid (0 Days)"
 */
export function formatPaymentTerms(terms: string | null | undefined): string {
  if (!terms) return 'N/A';
  const lower = terms.toLowerCase();
  if (lower === 'prepaid' || lower === 'prepay') return 'Prepaid (0 Days)';
  const match = terms.match(/\d+/);
  if (match) {
    const days = match[0];
    return `${days} Days Pay Later`;
  }
  return terms;
}

/**
 * Stay and booking dates in day-month-year form: "27 Nov 2026". Dates are calendar days (the
 * API sends "2026-11-27" or a midnight-UTC timestamp), so they're read as UTC to keep the
 * browser's timezone from shifting them by a day.
 */
export function formatDate(value: string | null | undefined, opts: { year?: boolean } = {}): string {
  if (!value) return '—';
  const day = value.slice(0, 10);
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(opts.year === false ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  });
}

/** "27 Nov → 28 Nov 2026" (year shown once when both dates share it). */
export function formatDateRange(from: string | null | undefined, to: string | null | undefined): string {
  if (!from || !to) return formatDate(from ?? to);
  if (from.slice(0, 10) === to.slice(0, 10)) return formatDate(from);
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  return `${formatDate(from, { year: !sameYear })} → ${formatDate(to)}`;
}
