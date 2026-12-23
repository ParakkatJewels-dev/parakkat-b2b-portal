import {
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { BookingState } from '../../types/booking';
import type { StatusCount } from '../../types/dashboard';

const AXIS = '#9b988f';
const GRID = 'rgba(120, 118, 111, 0.16)';
// The main series is drawn in the text colour (black in light mode, near-white in dark mode):
// the chart is wrapped in an element whose `color` is the theme ink, and SVG takes currentColor.
const INK_SERIES = 'currentColor';
const MONEY_SERIES = '#9b988f'; // warm grey
const EMPTY_RING = 'rgba(128, 128, 128, 0.18)'; // reads as a soft grey on light and dark cards
const TOOLTIP = {
  contentStyle: { borderRadius: 14, border: 'none', boxShadow: '0 8px 24px rgba(0,0,0,0.08)', fontSize: 14 },
  itemStyle: { padding: 0 },
};

function shortDay(day: string): string {
  return new Date(day).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

interface SeriesPoint {
  day: string;
  bookings: number;
  value: number;
}

/** Dual-line chart: bookings (count) + a money series (revenue or spend). */
export function TrendChart({ data, moneyLabel, height = 260 }: { data: SeriesPoint[]; moneyLabel: string; height?: number }) {
  const chartData = data.map((d) => ({ ...d, label: shortDay(d.day) }));
  return (
    <div className="text-[var(--ink)]">
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={chartData} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="label" stroke={AXIS} fontSize={14} tickLine={false} axisLine={false} />
        <YAxis yAxisId="left" stroke={AXIS} fontSize={14} tickLine={false} axisLine={false} width={36} />
        <YAxis
          yAxisId="right"
          orientation="right"
          stroke={AXIS}
          fontSize={14}
          tickLine={false}
          axisLine={false}
          width={48}
          tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : `${v}`)}
        />
        <Tooltip {...TOOLTIP} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 14 }} />
        <Line yAxisId="left" type="monotone" dataKey="bookings" name="Bookings" stroke={INK_SERIES} strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
        <Line yAxisId="right" type="monotone" dataKey="value" name={moneyLabel} stroke={MONEY_SERIES} strokeWidth={2} strokeDasharray="5 5" dot={false} activeDot={{ r: 4 }} />
      </LineChart>
    </ResponsiveContainer>
    </div>
  );
}

/** Generic donut with a legend showing value + share %. */
export function Donut({
  data,
  centerValue,
  centerLabel,
  valueFormat,
}: {
  data: { name: string; value: number; color: string }[];
  centerValue: string;
  centerLabel?: string;
  valueFormat?: (n: number) => string;
}) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const fmt = valueFormat ?? ((n: number) => String(n));
  // With nothing to show, draw a plain grey ring so the chart keeps its shape instead of a gap.
  const slices = total > 0 ? data : [{ name: 'empty', value: 1, color: EMPTY_RING }];
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative h-32 w-32 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={slices} dataKey="value" nameKey="name" innerRadius={44} outerRadius={62} paddingAngle={total > 0 ? 3 : 0} cornerRadius={6} stroke="none" isAnimationActive={total > 0}>
              {slices.map((d) => (
                <Cell key={d.name} fill={d.color} />
              ))}
            </Pie>
            {total > 0 && <Tooltip {...TOOLTIP} />}
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-2xl font-bold leading-none tabular-nums text-[var(--ink)]">{centerValue}</span>
          {centerLabel && <span className="mt-1 text-sm text-[var(--muted)]">{centerLabel}</span>}
        </div>
      </div>
      <ul className="w-full space-y-2 text-base">
        {data.map((d) => (
          <li key={d.name} className="flex items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: d.color }} />
            <span className="text-[var(--ink)]">{d.name}</span>
            <span className="ml-auto font-semibold tabular-nums text-[var(--ink)]">{fmt(d.value)}</span>
            <span className="w-12 text-right tabular-nums text-[var(--muted)]">{total ? Math.round((d.value / total) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const STATE_COLOR: Record<BookingState, string> = {
  COMMITTED: '#22c55e',
  CONFIRMED_ON_CREDIT: '#3b82f6',
  CONFIRMED: '#3b82f6',
  PAID: '#3b82f6',
  AWAITING_PAYMENT: '#f59e0b',
  COMMIT_FAILED: '#f59e0b',
  DRAFT: '#cbd5e1',
  CANCELLED: '#ef4444',
  EXPIRED: '#a855f7',
};

export function StatusDonut({ data }: { data: StatusCount[] }) {
  const total = data.reduce((s, d) => s + d.count, 0);
  const counted = data.map((d) => ({ name: d.state, value: d.count }));
  const chartData = total > 0 ? counted : [{ name: 'empty', value: 1 }];
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative h-44 w-44 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={chartData} dataKey="value" nameKey="name" innerRadius={56} outerRadius={78} paddingAngle={3} cornerRadius={6} stroke="none">
              {chartData.map((d) => (
                <Cell key={d.name} fill={total > 0 ? (STATE_COLOR[d.name as BookingState] ?? '#cbd5e1') : EMPTY_RING} />
              ))}
            </Pie>
            <Tooltip {...TOOLTIP} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-bold tabular-nums text-[var(--ink)]">{total}</span>
          <span className="text-sm text-[var(--muted)]">Total</span>
        </div>
      </div>
      <ul className="w-full min-w-0 space-y-2 text-base">
        {data.map((d) => (
          <li key={d.state} className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-slate-600">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: STATE_COLOR[d.state] ?? '#cbd5e1' }} />
              {d.state}
            </span>
            <span className="font-medium text-slate-900">{d.count}</span>
          </li>
        ))}
        {data.length === 0 && <li className="text-slate-400">No bookings yet.</li>}
      </ul>
    </div>
  );
}
