import { useQuery } from '@tanstack/react-query';
import { Link } from '../lib/router';
import { AppShell } from '../components/layout/AppShell';
import { PageHeader } from '../components/ui/kit';
import { StatCard, inr } from '../components/dashboard/StatCard';
import { StatusDonut, TrendChart } from '../components/dashboard/lazyCharts';
import { Icons } from '../components/layout/icons';
import * as dashboardApi from '../api/dashboard.api';
import { SkeletonStats, SkeletonChart, SkeletonTable } from '../components/ui/Skeleton';
import { CreditByPropertyCard } from './CreditByPropertyCard';
import { formatDateRange } from '../shared/format';
import { MobileHome } from '../shared/MobileHome';

const QUICK_ACTIONS = [
  { label: 'New Booking', to: '/book', primary: true },
  { label: 'Add Agent', to: '/agency/agents' },
  { label: 'Make Payment', to: '/agency/payments' },
  { label: 'Download Invoice', to: '/agency/payments' },
];

export function AgencyDashboard() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['agency-summary'],
    queryFn: dashboardApi.getAgencySummary,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  return (
    <AppShell title="Dashboard">
      <div className="hidden md:block"><PageHeader title="Dashboard" subtitle="Your bookings, spending and credit at a glance." /></div>
      {isLoading && (
        <div role="status" aria-label="Loading dashboard" className="space-y-6">
          <SkeletonStats count={4} />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <SkeletonChart className="h-64 lg:col-span-2" />
            <SkeletonChart className="h-64" />
          </div>
          <SkeletonTable rows={5} cols={4} />
        </div>
      )}
      {isError && <p className="text-sm text-red-600">Failed to load dashboard.</p>}

      {data && <MobileHome data={data} bookingsPath="/agency/bookings" />}
      {data && (
        <div className="hidden space-y-6 md:block">
          <div className="flex flex-wrap gap-2">
            {QUICK_ACTIONS.map((a) => (
              <Link
                key={a.label}
                to={a.to}
                className={`rounded-lg px-4 py-2 text-sm font-medium ${
                  a.primary ? 'bg-blue-600 text-white hover:bg-blue-700' : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {a.label}
              </Link>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
            <StatCard label="Total Bookings" value={data.kpis.totalBookings.toLocaleString('en-IN')} icon={<Icons.bookings />} accent="blue" />
            <StatCard label="Today's Bookings" value={String(data.kpis.todayBookings)} icon={<Icons.bookings />} accent="sky" />
            <StatCard label="Upcoming Check-ins" value={String(data.kpis.upcomingCheckIns)} icon={<Icons.resorts />} accent="violet" />
            <StatCard label="Booking Value" value={inr(data.kpis.totalSpend)} icon={<Icons.finance />} accent="green" />
            <StatCard label="Outstanding" value={inr(data.kpis.outstanding)} icon={<Icons.reports />} accent="amber" />
            <StatCard label="Available Credit" value={inr(data.kpis.available)} icon={<Icons.agencies />} accent="green" hint={`of ${inr(data.kpis.creditLimit)} limit`} highlight />
            <StatCard label="Active Agents" value={String(data.kpis.activeAgents)} icon={<Icons.agents />} accent="sky" />
          </div>

          <CreditByPropertyCard />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
              <h2 className="mb-4 text-sm font-semibold text-slate-700">Bookings &amp; Spend (last 7 days)</h2>
              <TrendChart data={data.series.map((s) => ({ day: s.day, bookings: s.bookings, value: s.spend }))} moneyLabel="Spend (₹)" />
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="mb-4 text-sm font-semibold text-slate-700">Bookings by Status</h2>
              <StatusDonut data={data.bookingsByStatus} />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="mb-4 text-sm font-semibold text-slate-700">Recent Bookings</h2>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase text-slate-400">
                  <th className="pb-2">Property / Room</th>
                  <th className="pb-2">Dates</th>
                  <th className="pb-2">Status</th>
                  <th className="pb-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {data.recentBookings.map((b) => (
                  <tr key={b.id} className="border-t border-slate-100">
                    <td className="py-2">
                      <div className="text-slate-700">{b.resortName}</div>
                      <div className="text-xs text-slate-400">{b.roomTypeName}</div>
                    </td>
                    <td className="py-2 text-slate-500">{formatDateRange(b.checkIn, b.checkOut)}</td>
                    <td className="py-2 text-slate-600">{b.state}</td>
                    <td className="py-2 text-right font-medium text-slate-900">{inr(b.agencyPrice)}</td>
                  </tr>
                ))}
                {data.recentBookings.length === 0 && (
                  <tr><td colSpan={4} className="py-6 text-center text-slate-400">No bookings yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </AppShell>
  );
}
