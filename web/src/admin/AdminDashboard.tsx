import { PiLightningBold } from 'react-icons/pi';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '../lib/router';
import { AppShell } from '../components/layout/AppShell';
import { PageHeader } from '../components/ui/kit';
import { inr } from '../components/dashboard/StatCard';
import { TrendChart } from '../components/dashboard/lazyCharts';
import { Icons, type IconName } from '../components/layout/icons';
import * as dashboardApi from '../api/dashboard.api';
import * as securityApi from '../api/security.api';
import * as adminApi from '../api/admin.api';
import { Skeleton, SkeletonChart, SkeletonLines, SkeletonTable } from '../components/ui/Skeleton';
import type { RecentBooking } from '../types/dashboard';
import { usePendingRegistrations } from '../hooks/usePendingRegistrations';

// --- KPI card with delta ------------------------------------------------------
type Accent = 'blue' | 'green' | 'amber' | 'violet' | 'sky' | 'rose';

function Kpi({
  label,
  value,
  icon,
  accent: _accent,
  sub,
  highlight = false,
}: {
  label: string;
  value: string;
  icon: IconName;
  accent: Accent;
  sub?: string;
  highlight?: boolean;
}) {
  const Icon = Icons[icon];
  return (
    <div
      className={`animate-fade-up flex flex-col justify-between gap-3 rounded-[22px] p-3.5 md:min-h-[148px] md:gap-0 md:p-4 ${
        highlight ? 'bg-[var(--accent-fill)] text-[#151515]' : 'bg-[var(--surface)] text-[var(--ink)]'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className={`text-base font-semibold leading-snug ${highlight ? 'text-[#151515]/80' : 'text-[var(--ink)] opacity-75'}`}>{label}</div>
        <Icon className={`h-5 w-5 shrink-0 ${highlight ? 'text-[#151515]/70' : 'text-[var(--muted)]'}`} />
      </div>
      <div className="md:mt-5">
        <div className="stat-value truncate text-[26px] font-bold leading-tight tabular-nums sm:text-[32px] xl:text-[24px] 2xl:text-[38px]">{value}</div>
        {sub && <div className={`mt-0.5 text-sm md:mt-1.5 ${highlight ? 'text-[#151515]/70' : 'text-[var(--muted)]'}`}>{sub}</div>}
      </div>
    </div>
  );
}

function Card({ title, action, children, className = '' }: { title?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-[24px] bg-[var(--surface)] p-5 ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="text-xl text-[var(--ink)]">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </div>
  );
}

const STATE_DOT: Record<string, string> = {
  COMMITTED: 'text-green-600 dark:text-green-400',
  CANCELLED: 'text-rose-600 dark:text-rose-400',
  EXPIRED: 'text-rose-600 dark:text-rose-400',
  AWAITING_PAYMENT: 'text-amber-600 dark:text-amber-400',
};
function stateLabel(s: string) {
  return s === 'COMMITTED' ? 'Confirmed' : s === 'AWAITING_PAYMENT' ? 'Pending' : s === 'CANCELLED' ? 'Cancelled' : s === 'EXPIRED' ? 'No Show' : 'Pending';
}

const GRADIENTS = ['from-sky-400 to-blue-500', 'from-emerald-400 to-green-500', 'from-amber-400 to-orange-500', 'from-violet-400 to-purple-500', 'from-rose-400 to-pink-500', 'from-cyan-400 to-teal-500'];


export function AdminDashboard() {
  // staleTime + no focus refetch so this heavy summary is fetched once and
  // shared with the sidebar's ['admin-summary'] query (no duplicate requests).
  const { data: rawSummary, isLoading } = useQuery({
    queryKey: ['admin-summary'],
    queryFn: dashboardApi.getAdminSummary,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  // Real integration state (mock vs live per provider) and real pending-review
  // applications — this panel previously showed fabricated placeholder data.
  const { data: integrations = [], isLoading: readingIntegrations } = useQuery({
    queryKey: ['integrations-status'],
    queryFn: securityApi.getIntegrations,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const { data: pendingApps } = useQuery({
    queryKey: ['pending-review-apps'],
    queryFn: () => adminApi.listApplications(['VERIFICATION', 'REVIEW'], 1, 4),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const [range, setRange] = useState<'7' | '30' | '90' | 'all'>('7');
  const pendingApprovals = usePendingRegistrations();
  const today = new Date().toLocaleDateString('en-CA');
  const todayBookings = rawSummary?.series?.find((p) => p.day.slice(0, 10) === today)?.bookings ?? 0;

  const data = useMemo(() => {
    if (!rawSummary) return null;
    const N = range === '7' ? 7 : range === '30' ? 30 : range === '90' ? 90 : rawSummary.series.length;
    const series = rawSummary.series.slice(-N);

    const N_bookings = range === '7' ? 5 : range === '30' ? 10 : range === '90' ? 15 : rawSummary.recentBookings.length;
    const recentBookings = rawSummary.recentBookings.slice(0, N_bookings);

    const totalBookings = series.reduce((sum, s) => sum + s.bookings, 0);
    const totalRevenue = series.reduce((sum, s) => sum + s.revenue, 0);

    return {
      ...rawSummary,
      series,
      recentBookings,
      kpis: {
        ...rawSummary.kpis,
        totalBookings: totalBookings || rawSummary.kpis.totalBookings,
        totalRevenue: totalRevenue || rawSummary.kpis.totalRevenue,
      },
    };
  }, [rawSummary, range]);

  return (
    <AppShell title="Dashboard">
      <PageHeader
        title="Dashboard"
        actions={
          <>
            <div className="relative flex h-11 items-center gap-2 rounded-full border border-[var(--field-border)] max-md:hidden bg-[var(--surface)] px-4 text-sm font-medium text-[var(--ink)] transition-colors hover:border-[var(--ink)]">
              <Icons.bookings className="h-4 w-4 shrink-0 text-[var(--ink)]" />
              <select
                value={range}
                onChange={(e) => setRange(e.target.value as any)}
                className="cursor-pointer border-0 !bg-transparent py-0.5 pr-1.5 text-sm text-[var(--ink)] outline-none"
              >
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
                <option value="90">Last 90 days</option>
                <option value="all">All time</option>
              </select>
            </div>
            <div className="max-md:hidden"><QuickActions /></div>
          </>
        }
      />

      {isLoading && (
        <div role="status" aria-label="Loading dashboard" className="space-y-3">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="flex min-h-[132px] flex-col justify-between rounded-[22px] bg-[var(--surface)] p-4">
                <Skeleton className="h-4 w-28" />
                <div>
                  <Skeleton className="h-8 w-20" />
                  <Skeleton className="mt-2 h-3 w-24" />
                </div>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-4">
            <SkeletonChart className="h-72 xl:col-span-2" />
            <div className="rounded-[22px] bg-[var(--surface)] p-4 xl:col-span-2"><Skeleton className="mb-3 h-5 w-40" /><SkeletonLines rows={5} /></div>
          </div>
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-4">
            <div className="flex flex-col gap-3 xl:col-span-2">
              <SkeletonTable rows={4} />
              <div className="rounded-[22px] bg-[var(--surface)] p-4"><Skeleton className="mb-3 h-5 w-40" /><SkeletonLines rows={3} /></div>
            </div>
            <div className="rounded-[22px] bg-[var(--surface)] p-4 xl:col-span-2"><Skeleton className="mb-3 h-5 w-32" /><SkeletonLines rows={6} /></div>
          </div>
        </div>
      )}

      {data && (
        <div className="space-y-3">
          {/* KPI row — real figures only; the selected range is the context. */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <Kpi label="Bookings Today" value={todayBookings.toLocaleString('en-IN')} icon="bookings" accent="blue" sub="made today" highlight />
            <Kpi label="Pending Approvals" value={pendingApprovals.toLocaleString('en-IN')} icon="ticket" accent="amber" sub="registrations to review" />
            <Kpi label="Pending Payments" value={inr(data.paymentOverview.pending)} icon="reports" accent="violet" sub="awaiting settlement" />
            <Kpi label="Active Agencies" value={data.kpis.activeAgencies.toLocaleString('en-IN')} icon="agencies" accent="sky" sub="currently active" />
            <Kpi label="Active Agents" value={data.kpis.activeAgents.toLocaleString('en-IN')} icon="agents" accent="green" sub="currently active" />
          </div>

          {/* Row 1: trend + recent */}
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-4">
            <Card title="Booking Trend" className="xl:col-span-2">
              <TrendChart data={data.series.map((s) => ({ day: s.day, bookings: s.bookings, value: s.revenue }))} moneyLabel="Revenue (₹)" height={230} />
            </Card>

            <Card title="Recent Bookings" className="flex flex-col xl:col-span-2">
              <ul className="space-y-1">
                {data.recentBookings.map((b, i) => (
                  <RecentRow key={b.id} b={b} grad={GRADIENTS[i % GRADIENTS.length]} />
                ))}
                {data.recentBookings.length === 0 && <li className="text-sm text-slate-400 dark:text-slate-500">No bookings yet.</li>}
              </ul>
              <Link to="/admin/bookings" className="mt-auto flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[var(--primary)] px-4 text-base font-semibold text-[var(--on-primary)] transition-colors hover:bg-[var(--primary-hover)]">
                View All <span aria-hidden="true">→</span>
              </Link>
            </Card>
          </div>

          {/* Row 2: top agencies + booking status + system status */}
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-4">
            {/* Left: top agencies with the registrations waiting below, so the column has no empty space. */}
            <div className="flex flex-col gap-3 xl:col-span-2">
              <Card title="Top Performing Agencies" action={<Link to="/reports" className="text-base font-semibold text-blue-600 transition-colors">View All</Link>}>
                <div className="overflow-x-auto rounded-xl border border-[var(--field-border)]">
                  <table className="w-full text-base">
                    <thead>
                      <tr className="text-left text-[13px] uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        <th className="px-3 py-2.5 font-semibold">Agency</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Bookings</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Revenue</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Outstanding</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/40">
                      {data.topAgencies.map((a) => (
                        <tr key={a.agencyId} className="border-t border-slate-100 dark:border-slate-800/40 hover:bg-slate-50/50 dark:hover:bg-slate-900/10">
                          <td className="px-3 py-3 font-semibold text-[var(--ink)]">{a.agencyName}</td>
                          <td className="px-3 py-3 text-right tabular-nums text-[var(--ink)]">{a.bookings}</td>
                          <td className="px-3 py-3 text-right tabular-nums text-[var(--ink)]">{inr(a.revenue)}</td>
                          <td className="px-3 py-3 text-right tabular-nums text-amber-600 dark:text-amber-400">{inr(a.outstanding)}</td>
                        </tr>
                      ))}
                      {data.topAgencies.length === 0 && (
                        <tr><td colSpan={4} className="px-4 py-8 text-center text-sm text-[var(--muted)]">No agency revenue yet.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
              {/* Pending approvals — real applications waiting in REVIEW. */}
            <Card title="Pending Approvals" className="flex-1" action={<Link to="/admin/agencies?tab=pending" className="text-base font-semibold text-blue-600 transition-colors">View All ({pendingApprovals})</Link>}>
              {pendingApps && pendingApps.items.length > 0 ? (
                <div className="grid grid-cols-1 gap-2">
                  {pendingApps.items.map((a) => (
                    <div key={a.id} className="flex items-center gap-3 rounded-[18px] bg-[var(--inner)] p-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--muted)]"><Icons.agencies className="h-[18px] w-[18px]" /></span>
                      <div className="min-w-0 flex-1 leading-tight">
                        <div className="truncate text-base font-semibold text-[var(--ink)]">{a.legalName ?? 'Unnamed application'}</div>
                        <div className="mt-0.5 truncate text-sm text-[var(--muted)]">{a.isIndependent ? 'Independent Agent' : 'Agency Registration'}</div>
                      </div>
                      <Link to={`/admin/applications/${a.id}`} className="rounded-full bg-[var(--surface)] px-3.5 py-1.5 text-base text-[var(--ink)] transition-colors hover:bg-[var(--line)]">Review</Link>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-base text-[var(--muted)]">No applications waiting for review.</p>
              )}
            </Card>
              </div>


            <Card title="Integrations" className="xl:col-span-2" action={<Link to="/admin/integrations" className="text-base font-semibold text-blue-600 transition-colors">Manage</Link>}>
              {/* Real runtime state per provider — 'Live' when a real integration
                  is active, 'Mock' when the dev/test fallback is serving it. */}
              <ul className="space-y-3">
                {integrations.map((s) => {
                  const healthy = s.live && s.configured;
                  const label = s.key === 'google-sheet' ? (healthy ? 'Connected' : s.configured ? 'Link saved' : 'No link') : healthy ? 'Live' : s.live ? 'Config missing' : 'Mock';
                  return (
                    <li key={s.key} className="flex items-center gap-2">
                      <div className="min-w-0 flex-1 leading-tight">
                        <div className="text-base font-semibold text-[var(--ink)]">{s.name}</div>
                        <div className="text-sm text-[var(--muted)]">{s.category} · {s.provider}</div>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--inner)] px-2.5 py-1 text-sm text-[var(--ink)]">
                        <span className={`h-1.5 w-1.5 rounded-full ${healthy ? 'bg-[#22a06b]' : 'bg-[#e0a33a]'}`} />
                        {label}
                      </span>
                    </li>
                  );
                })}
                {readingIntegrations ? <li><SkeletonLines rows={5} /></li> : integrations.length === 0 && <li className="text-sm text-[var(--muted)]">The integration status could not be loaded.</li>}
              </ul>
            </Card>
          </div>

        </div>
      )}
    </AppShell>
  );
}

const QUICK_ACTIONS: { label: string; to: string; icon: IconName }[] = [
  { label: 'Add Agency', to: '/admin/agencies', icon: 'agencies' },
  { label: 'Pricing & Policies', to: '/admin/pricing', icon: 'pricing' },
  { label: 'Broadcast Notification', to: '/admin/notifications', icon: 'bell' },
  { label: 'Invoices & Finance', to: '/admin/finance', icon: 'reports' },
];

function QuickActions() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex h-11 items-center gap-2 rounded-full bg-[var(--primary)] px-5 text-sm text-[var(--on-primary)] transition-colors hover:bg-[var(--primary-hover)] active:scale-[0.98]"
      >
        <PiLightningBold aria-hidden className="h-4 w-4" /> Quick Actions
        <Icons.chevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-2 w-60 overflow-hidden rounded-[20px] border border-[var(--field-border)] bg-[var(--surface)] p-1.5 shadow-xl animate-fade-in">
          {QUICK_ACTIONS.map((a) => {
            const Icon = Icons[a.icon];
            return (
              <button
                key={a.label}
                onClick={() => {
                  setOpen(false);
                  navigate(a.to);
                }}
                className="flex w-full items-center gap-2.5 rounded-2xl px-2.5 py-2 text-left text-sm text-[var(--ink)] transition-colors hover:bg-[var(--inner)]"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--inner)] text-[var(--muted)]">
                  <Icon className="h-4 w-4" />
                </span>
                {a.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function RecentRow({ b, grad: _grad }: { b: RecentBooking; grad: string }) {
  const ref = `BK-${b.id.slice(0, 8).toUpperCase()}`;
  const initials = b.resortName
    .replace(/^Parakkat\s+/i, '')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
  return (
    <li className="flex items-center gap-3 rounded-2xl p-2 transition-colors hover:bg-[var(--inner)]">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--inner)] text-sm text-[var(--muted)]">{initials}</span>
      <div className="min-w-0 flex-1 leading-tight">
        <div className="truncate text-base font-semibold text-[var(--ink)]">{ref}</div>
        <div className="mt-0.5 truncate text-sm text-[var(--muted)]">
          {b.resortName} · {b.guests != null ? `${b.guests} guests · ` : ''}
          {b.nights}n
        </div>
      </div>
      <div className="text-right leading-tight">
        <div className="text-base font-bold tabular-nums text-[var(--ink)]">{inr(b.agencyPrice)}</div>
        <div className={`mt-0.5 inline-flex items-center gap-1 text-sm ${STATE_DOT[b.state] ?? 'text-blue-600'}`}>
          <span className="h-1.5 w-1.5 rounded-full bg-current" />
          {stateLabel(b.state)}
        </div>
      </div>
    </li>
  );
}
