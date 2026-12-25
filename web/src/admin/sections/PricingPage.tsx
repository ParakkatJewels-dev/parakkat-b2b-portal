import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { AppShell } from '../../components/layout/AppShell';
import { Badge, Button, DataTable, Field, Input, PageHeader, Select, inr, type Column } from '../../components/ui/kit';
import { Loading } from '../../components/ui/PageSkeletons';
import { Skeleton, SkeletonTable } from '../../components/ui/Skeleton';
import * as pricingApi from '../../api/pricing.api';
import type { AxisRatesRoom, RatePlan } from '../../api/pricing.api';
import { Link } from '../../lib/router';
import { RateCardTable } from './RateCardTable';
import { ChoiceBox } from '../../shared/StaySearch';

const PLANS: RatePlan[] = ['EP', 'CP', 'MAP', 'AP'];
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const todayStr = () => ymd(new Date());
function addDays(base: string, n: number): string {
  const d = new Date(`${base}T00:00:00`);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

/** The full rate card when the source has one; otherwise the rates for chosen dates. */
export function PricingPage() {
  const [resortId, setResortId] = useState<string | undefined>(undefined);
  const [date, setDate] = useState(todayStr());
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['rate-card', resortId, date],
    queryFn: () => pricingApi.getRateCard({ resortId, date }),
    enabled: !!date,
    placeholderData: keepPreviousData,
  });
  if (data && !data.rateCard) return <DatedRates />;

  return (
    <AppShell>
      <PageHeader title="Pricing" subtitle="Agency prices for one night, with GST, for every season and tier. Weekend means Friday and Saturday nights." />
      <div className="mb-3 flex flex-wrap items-stretch gap-3 rounded-2xl bg-[var(--surface)] p-4">
        <div className="w-full font-bold sm:w-80">
          <ChoiceBox label="Property" value={data?.resortId ?? ''} onChange={setResortId}>
            {!data && <option value="">Loading...</option>}
            {(data?.resorts ?? []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </ChoiceBox>
        </div>
        <label className="block w-full cursor-pointer rounded-2xl border border-[var(--field-border)] bg-[var(--surface)] px-4 py-3 transition-colors hover:border-[var(--ink)] focus-within:border-[var(--ink)] focus-within:ring-1 focus-within:ring-[var(--ink)] sm:w-60">
          <span className="block text-sm font-bold text-[var(--ink)]">Show rates for</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 w-full border-0 !bg-transparent p-0 text-lg font-bold text-[var(--ink)] outline-none" />
        </label>
        {date !== todayStr() && <Button className="min-h-11 self-center" onClick={() => setDate(todayStr())}>Today</Button>}
      </div>
      {isError ? (
        <p role="alert" className="rounded-2xl bg-[var(--surface)] p-6 text-center text-sm text-[var(--ink)]">
          Rates could not be loaded. <button type="button" onClick={() => refetch()} className="underline underline-offset-2">Try again</button>
        </p>
      ) : isLoading ? (
        <Loading label="Loading prices">
          <div className="hidden md:block"><SkeletonTable rows={8} cols={6} /></div>
          <div className="space-y-3 md:hidden">
            {[0, 1, 2].map((i) => (
              <div key={i} className="space-y-3 rounded-[20px] bg-[var(--surface)] p-4">
                <div className="flex items-center justify-between gap-3"><Skeleton className="h-5 w-2/5" /><Skeleton className="h-8 w-16 rounded-full" /></div>
                <Skeleton className="h-24 w-full rounded-xl" />
              </div>
            ))}
          </div>
        </Loading>
      ) : data?.rateCard ? (
        <RateCardTable card={data.rateCard} isToday={data.rateCard.date === todayStr()} />
      ) : (
        <p className="rounded-2xl bg-[var(--surface)] p-10 text-center text-sm text-[var(--muted)]">Choose a date.</p>
      )}
    </AppShell>
  );
}

function DatedRates() {
  const [resortId, setResortId] = useState<string | undefined>(undefined);
  const [checkIn, setCheckIn] = useState(todayStr());
  const [checkOut, setCheckOut] = useState(addDays(todayStr(), 2));

  const { data, isLoading, isError } = useQuery({
    queryKey: ['axis-rates', resortId, checkIn, checkOut],
    queryFn: () => pricingApi.getAxisRates({ resortId, checkIn, checkOut }),
    enabled: checkOut > checkIn,
  });

  const resorts = data?.resorts ?? [];
  const rooms = data?.rooms ?? [];
  const effResort = data?.resortId ?? resortId ?? '';
  const nights = data?.rooms?.[0]?.plans?.[0]?.nights ?? 0;

  const cols: Column<AxisRatesRoom>[] = [
    {
      header: 'Room type',
      render: (r) => (
        <div>
          <div className="font-medium text-slate-800">{r.roomTypeName}</div>
          <div className="text-xs text-slate-400">{r.roomTypeId} · {r.availableCount} available</div>
        </div>
      ),
    },
    {
      header: 'Occupancy',
      render: (r) => (
        <span className="text-slate-500">
          base {r.occupancy.baseOccupancy} · max {r.occupancy.maxOccupancy} ({r.occupancy.maxAdults}A/{r.occupancy.maxChildren}C)
        </span>
      ),
    },
    {
      header: 'Net rate / night (avg)',
      render: (r) => (
        <div className="flex flex-wrap gap-1">
          {PLANS.map((p) => {
            const pr = r.plans.find((x) => x.plan === p);
            return pr ? <Badge key={p} tone="blue">{p} {inr(pr.avgNightlyRate)}</Badge> : null;
          })}
        </div>
      ),
    },
    { header: 'Day use', align: 'right', render: (r) => (r.dayUseRate != null ? inr(r.dayUseRate) : <span className="text-slate-300">—</span>) },
    {
      header: 'Restrictions',
      render: (r) => {
        const none = !r.restrictions.closedToArrival && !r.restrictions.closedToDeparture && !r.restrictions.stopSell && r.restrictions.minNights <= 1;
        return (
          <div className="flex flex-wrap gap-1">
            {r.restrictions.minNights > 1 && <Badge tone="amber">min {r.restrictions.minNights}n</Badge>}
            {r.restrictions.closedToArrival && <Badge tone="red">CTA</Badge>}
            {r.restrictions.closedToDeparture && <Badge tone="red">CTD</Badge>}
            {r.restrictions.stopSell && <Badge tone="red">Stop-sell</Badge>}
            {none && <span className="text-xs text-slate-400">None</span>}
          </div>
        );
      },
    },
  ];

  return (
    <AppShell>
      <PageHeader
        title="Pricing"
        subtitle="Rate plans, occupancy and restrictions are sourced from CRS. Rates shown are NET (pre-markup); the portal applies each agency's markup at booking."
      />
      <div className="mb-3 flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <Field label="Property">
          <Select value={effResort} onChange={(v) => setResortId(v)} options={resorts.map((r) => ({ value: r.id, label: r.name }))} />
        </Field>
        <Field label="Check-in"><Input type="date" min={todayStr()} value={checkIn} onChange={(e) => setCheckIn(e.target.value)} /></Field>
        <Field label="Check-out"><Input type="date" min={addDays(checkIn, 1)} value={checkOut} onChange={(e) => setCheckOut(e.target.value)} /></Field>
        {nights > 0 && <span className="pb-2 text-xs text-slate-400">{nights} night{nights === 1 ? '' : 's'}</span>}
      </div>
      {isError ? (
        <p role="alert" className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
          Rates and availability could not be loaded from the property system. Please try again shortly.
        </p>
      ) : (
        <DataTable columns={cols} rows={rooms} rowKey={(r) => r.roomTypeId} empty="No rooms for this property / date range." loading={isLoading} />
      )}
      <p className="mt-3 text-xs text-slate-400">
        Read-only. Rate plans, per-date rates and restrictions (min-stay, CTA/CTD, stop-sell) come from CRS and cannot be edited here.
        Tier markups are in <Link to="/admin/settings" className="text-blue-600 hover:underline">System Settings</Link>, under Agency Tiers.
      </p>
    </AppShell>
  );
}
