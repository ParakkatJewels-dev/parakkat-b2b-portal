import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PiCheckBold,
  PiCopyBold,
  PiInfoBold,
  PiTicketBold,
} from 'react-icons/pi';
import { AppShell } from '../../components/layout/AppShell';
import {
  Badge,
  Button,
  DataTable,
  Modal,
  Select,
  PageHeader,
  Stat,
  inr,
  type Column,
} from '../../components/ui/kit';
import * as couponsApi from '../../api/coupons.api';
import type { CouponBooking, SalesAgentIncentive } from '../../api/coupons.api';
import { showAlert, showToast } from '../../lib/alerts';

const errorText = (err: unknown) =>
  (err as { response?: { data?: { message?: string } } }).response?.data?.message ??
  'Something went wrong.';
const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

function CopyCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="inline-flex items-center gap-2">
      <span className="rounded-lg border border-dashed border-[var(--ink)] px-2.5 py-1 font-mono text-base font-bold tracking-wider text-[var(--ink)]">
        {code}
      </span>
      <button
        type="button"
        aria-label={`Copy ${code}`}
        onClick={() => void navigator.clipboard.writeText(code).then(() => setCopied(true))}
        className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--inner)] hover:text-[var(--ink)]"
      >
        {copied ? (
          <PiCheckBold aria-hidden className="text-green-600" />
        ) : (
          <PiCopyBold aria-hidden />
        )}
      </button>
    </span>
  );
}

/** Coupons: each sales person's code, which an admin adds or changes. Incentives: every booking made with a code. */
export function IncentivesPage({ view = 'incentives' }: { view?: 'coupons' | 'incentives' }) {
  const coupons = view === 'coupons';
  const [editing, setEditing] = useState<SalesAgentIncentive | null>(null);
  const [person, setPerson] = useState('all');
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['incentives'],
    queryFn: couponsApi.listIncentives,
  });
  const bookingsQuery = useQuery({
    queryKey: ['incentives', 'bookings'],
    queryFn: couponsApi.incentiveBookingList,
    enabled: !coupons,
  });
  const agents = data?.agents ?? [];
  const canGenerate = data?.canGenerate ?? false;
  const all = bookingsQuery.data ?? [];
  const bookings = person === 'all' ? all : all.filter((b) => b.salesUserId === person);
  const checkouts = new Set(bookings.map((b) => b.groupId ?? b.id)).size;
  const value = bookings.reduce((s, b) => s + b.value, 0);

  const couponColumns: Column<SalesAgentIncentive>[] = [
    {
      header: 'Sales person',
      render: (a) => (
        <div>
          <div className="font-bold text-[var(--ink)]">{a.name || a.email}</div>
          {a.name && <div className="text-xs text-[var(--muted)]">{a.email}</div>}
          {a.status === 'SUSPENDED' && <Badge tone="red">Inactive</Badge>}
        </div>
      ),
    },
    {
      header: 'Coupon code',
      render: (a) =>
        a.code ? (
          <CopyCode code={a.code} />
        ) : (
          <span className="text-[var(--muted)]">No code yet</span>
        ),
    },
    ...(canGenerate
      ? ([
          {
            header: 'Actions',
            render: (a) => (
              <Button
                variant={a.code ? 'secondary' : 'primary'}
                onClick={() => setEditing(a)}
                className="!px-4"
              >
                <PiTicketBold aria-hidden /> {a.code ? 'Change code' : 'Add code'}
              </Button>
            ),
          },
        ] as Column<SalesAgentIncentive>[])
      : []),
  ];

  const bookingColumns: Column<CouponBooking>[] = [
    { header: 'Sl No', render: (b) => bookings.indexOf(b) + 1 },
    {
      header: 'Booking ID',
      className: 'font-mono text-xs font-medium',
      render: (b) => (
        <div>
          <div>{b.id.slice(0, 8)}</div>
          {canGenerate && (
            <div className="font-sans text-xs text-[var(--muted)]">
              {b.salesName} · {b.code}
            </div>
          )}
        </div>
      ),
    },
    { header: 'Date', render: (b) => day(b.createdAt) },
    {
      header: 'Agent / Agency',
      render: (b) => (
        <div>
          <div className="font-bold text-[var(--ink)]">{b.agentName}</div>
          <div className="text-xs text-[var(--muted)]">{b.agencyName}</div>
        </div>
      ),
    },
    {
      header: 'Incentive',
      render: () => <span className="text-[var(--muted)]">Not set yet</span>,
    },
  ];

  return (
    <AppShell>
      <PageHeader
        title={coupons ? 'Coupons' : 'Incentives'}
        subtitle={
          coupons
            ? canGenerate
              ? "Each sales person's coupon code. Agents and agencies type it at checkout."
              : 'Your coupon code. Agents and agencies type it at checkout.'
            : canGenerate
              ? "Every booking made with a sales person's coupon code."
              : 'Every booking made with your coupon code.'
        }
      />

      <p className="mb-4 flex items-start gap-2 rounded-2xl border border-[#d9de4f] bg-[#eef36b]/25 px-4 py-3 text-sm text-[var(--ink)]">
        <PiInfoBold aria-hidden className="mt-0.5 shrink-0" />
        Agents and agencies type the code at checkout. Every booking made with it counts, cancelled
        ones too. The guest discount and the incentive amount are not set yet.
      </p>

      {coupons ? (
        <DataTable
          columns={couponColumns}
          rows={agents}
          rowKey={(a) => a.userId}
          loading={isLoading}
          failed={isError}
          onRetry={() => void refetch()}
          empty={
            canGenerate
              ? 'No sales staff yet. Add one in User Management as Sales Manager or Sales Executive.'
              : 'Your coupon code is not ready yet. Ask an admin to make one.'
          }
        />
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Stat label="Bookings" value={checkouts} loading={!bookingsQuery.data} tone="green" />
            <Stat label="Rooms" value={bookings.length} loading={!bookingsQuery.data} tone="sky" />
            <Stat
              label="Booking value"
              value={inr(value)}
              loading={!bookingsQuery.data}
              tone="violet"
            />
          </div>
          {canGenerate && agents.length > 1 && (
            <div className="mb-4">
              <Select
                value={person}
                onChange={setPerson}
                options={[
                  { value: 'all', label: 'All sales staff' },
                  ...agents.map((a) => ({ value: a.userId, label: a.name || a.email })),
                ]}
              />
            </div>
          )}
          <DataTable
            columns={bookingColumns}
            rows={bookings}
            rowKey={(b) => b.id}
            loading={bookingsQuery.isLoading}
            failed={bookingsQuery.isError}
            onRetry={() => void bookingsQuery.refetch()}
            empty="No bookings made with a coupon code yet."
          />
        </>
      )}

      {editing && <CodeModal agent={editing} onClose={() => setEditing(null)} />}
    </AppShell>
  );
}

const COUPON_PATTERN = /^[A-Z0-9][A-Z0-9-]{2,19}$/;

/** The admin types the sales person's coupon code. An earlier code of theirs stops working. */
function CodeModal({ agent, onClose }: { agent: SalesAgentIncentive; onClose: () => void }) {
  const qc = useQueryClient();
  const [code, setCode] = useState(agent.code ?? '');
  const [tried, setTried] = useState(false);
  const problem = !code
    ? 'Type a coupon code.'
    : COUPON_PATTERN.test(code)
      ? null
      : 'A coupon code has 3 to 20 letters, numbers or dashes.';
  const unchanged = code === (agent.code ?? '');
  const save = useMutation({
    mutationFn: () => couponsApi.setCoupon(agent.userId, code),
    onSuccess: (c) => {
      void qc.invalidateQueries({ queryKey: ['incentives'] });
      void showToast('success', `${c.code} is ${agent.name || agent.email}'s coupon code`);
      onClose();
    },
    onError: (err) => void showAlert('error', errorText(err)),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (problem || unchanged) return;
    save.mutate();
  };
  return (
    <Modal
      title={agent.code ? 'Change coupon code' : 'Add coupon code'}
      closeOutside={false}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="coupon-form"
            disabled={save.isPending || unchanged}
          >
            <PiTicketBold aria-hidden /> {save.isPending ? 'Saving…' : 'Save code'}
          </Button>
        </>
      }
    >
      <form id="coupon-form" onSubmit={submit} noValidate>
        <p className="mb-4 text-sm text-[var(--muted)]">
          For {agent.name || agent.email}. Agents and agencies type it at checkout, and their
          bookings count for this person.
        </p>
        <label htmlFor="coupon-code" className="mb-1.5 block text-sm font-bold text-[var(--ink)]">
          Coupon code
        </label>
        <input
          id="coupon-code"
          autoFocus
          value={code}
          maxLength={20}
          autoComplete="off"
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s/g, ''))}
          placeholder="e.g. KERALA25"
          className="h-12 w-full rounded-2xl border border-[var(--field-border)] bg-[var(--surface)] px-4 font-mono text-base font-bold tracking-wider text-[var(--ink)] outline-none placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-[var(--muted)] focus:border-[var(--ink)] focus:ring-1 focus:ring-[var(--ink)]"
        />
        {tried && problem ? (
          <p className="mt-1.5 text-sm text-red-600">{problem}</p>
        ) : agent.code && !unchanged ? (
          <p className="mt-1.5 text-sm text-[var(--muted)]">
            {agent.code} will stop working at checkout. Bookings made with it still count.
          </p>
        ) : (
          <p className="mt-1.5 text-sm text-[var(--muted)]">3 to 20 letters, numbers or dashes.</p>
        )}
      </form>
    </Modal>
  );
}
