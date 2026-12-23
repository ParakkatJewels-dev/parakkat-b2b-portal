import type { NightStatus } from '../api/pricing.api';

export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function addDays(base: string, n: number): string {
  const d = new Date(`${base}T00:00:00`);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

export const STATUS_LOOK: Record<NightStatus, { label: string; className: string }> = {
  free: { label: 'Free', className: 'bg-green-100 text-green-900' },
  named: { label: 'Booked', className: 'bg-slate-200 text-slate-700' },
  marked: { label: 'Coloured or unclear', className: 'bg-amber-100 text-amber-900' },
};
