import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { PiXBold } from 'react-icons/pi';
import { AppShell } from '../../components/layout/AppShell';
import { Badge, Button, DataTable, PageHeader, SearchInput, Select, Stat, Toolbar, type Column, type Tone } from '../../components/ui/kit';
import { useDebounced, usePage } from '../../hooks/usePage';
import { useSearchParams } from '../../lib/router';
import * as usersApi from '../../api/users.api';
import type { ActivityCategory, ActivityEntry, ActivityRole, ActivityRoleFilter } from '../../api/users.api';

const CATEGORIES: { value: ActivityCategory; label: string }[] = [
  { value: 'SIGN_IN', label: 'Sign-ins' },
  { value: 'USERS', label: 'Users & agents' },
  { value: 'AGENCIES', label: 'Agencies' },
  { value: 'REGISTRATIONS', label: 'Registrations' },
  { value: 'BOOKINGS', label: 'Bookings' },
  { value: 'FINANCE', label: 'Payments & invoices' },
  { value: 'PROPERTIES', label: 'Properties & pricing' },
  { value: 'SETTINGS', label: 'Settings' },
  { value: 'SYSTEM', label: 'Other' },
];
const categoryLabel = (c: ActivityCategory) => CATEGORIES.find((x) => x.value === c)?.label ?? c;

const ROLES: { value: ActivityRole; label: string; tone: Tone }[] = [
  { value: 'ADMIN', label: 'Admin', tone: 'violet' },
  { value: 'SALES_MANAGER', label: 'Sales Manager', tone: 'blue' },
  { value: 'SALES_EXECUTIVE', label: 'Sales Executive', tone: 'amber' },
  { value: 'VERIFIER', label: 'Verifier', tone: 'slate' },
  { value: 'AGENCY', label: 'Agency', tone: 'green' },
  { value: 'AGENT', label: 'Agent', tone: 'sky' },
  { value: 'APPLICANT', label: 'Applicant', tone: 'slate' },
  { value: 'SYSTEM', label: 'System', tone: 'slate' },
];
const roleOf = (r: ActivityRole) => ROLES.find((x) => x.value === r) ?? { value: r, label: r, tone: 'slate' as Tone };

const when = (iso: string) => {
  const d = new Date(iso);
  return {
    day: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
    time: d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }),
  };
};

const dateField =
  'h-10 rounded-full border-0 bg-[var(--surface)] px-4 text-sm text-[var(--ink)] outline-none ring-1 ring-inset ring-transparent focus:ring-[var(--accent)]';

/** Who did what in the portal, and when: the audit log in plain words, for admins. */
export function ActivityLogPage() {
  // Opened from a user's row in Users: their activity only, until the admin clears it.
  const [params, setParams] = useSearchParams();
  const userId = params.get('user') ?? undefined;
  const userName = params.get('name') ?? 'this user';

  const [search, setSearch] = useState('');
  const [role, setRole] = useState<'all' | ActivityRoleFilter>('all');
  const [category, setCategory] = useState<'all' | ActivityCategory>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const settledSearch = useDebounced(search.trim());
  const filtered = Boolean(settledSearch || role !== 'all' || category !== 'all' || from || to || userId);
  const [page, setPage] = usePage(`${settledSearch} ${role} ${category} ${from} ${to} ${userId}`);

  const query: usersApi.ActivityQuery = {
    page,
    search: settledSearch || undefined,
    userId,
    role: role === 'all' ? undefined : role,
    category: category === 'all' ? undefined : category,
    from: from || undefined,
    to: to || undefined,
  };
  const { data, isLoading, isError, isPlaceholderData, refetch } = useQuery({
    queryKey: ['activity', query],
    queryFn: () => usersApi.listActivity(query),
    placeholderData: keepPreviousData,
    // New activity shows up while the page is open.
    refetchInterval: 30_000,
  });

  const clear = () => {
    setSearch('');
    setRole('all');
    setCategory('all');
    setFrom('');
    setTo('');
    if (userId) setParams({}, { replace: true });
  };

  const columns: Column<ActivityEntry>[] = [
    {
      header: 'When',
      render: (e) => {
        const t = when(e.at);
        return (
          <div className="whitespace-nowrap">
            <div className="font-bold text-[var(--ink)]">{t.time}</div>
            <div className="text-sm text-[var(--muted)]">{t.day}</div>
          </div>
        );
      },
    },
    {
      header: 'Who',
      render: (e) =>
        e.actor ? (
          <div>
            <div className="font-bold text-[var(--ink)]">{e.actor.name || e.actor.email}</div>
            {e.actor.name && <div className="text-sm text-[var(--muted)]">{e.actor.email}</div>}
          </div>
        ) : (
          <span className="text-[var(--muted)]">{e.role === 'APPLICANT' ? 'Applicant' : 'System'}</span>
        ),
    },
    { header: 'Role', render: (e) => <Badge tone={roleOf(e.role).tone}>{roleOf(e.role).label}</Badge> },
    {
      header: 'Activity',
      render: (e) => (
        <div>
          <Badge tone={e.tone}>
            <span className="font-bold">{e.label}</span>
          </Badge>
          {e.detail && <div className="mt-1.5 max-w-md text-[15px] text-[var(--ink)]">{e.detail}</div>}
          <div className="mt-1 text-sm text-[var(--muted)]">{categoryLabel(e.category)}</div>
        </div>
      ),
    },
    {
      header: 'On',
      render: (e) =>
        e.target ? (
          <div>
            <div className="text-[var(--ink)]">{e.target.name ?? e.target.type}</div>
            <div className="text-sm text-[var(--muted)]">
              {e.target.name ? `${e.target.type} · ` : ''}
              <span className="font-mono">{e.target.ref}</span>
            </div>
          </div>
        ) : (
          <span className="text-[var(--muted)]">—</span>
        ),
    },
  ];

  const summary = data?.summary;

  return (
    <AppShell>
      <PageHeader title="Activity Log" subtitle="Who did what in the portal, and when." />

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Activity today" value={summary?.today} loading={!summary} tone="blue" />
        <Stat label="Sign-ins today" value={summary?.signInsToday} loading={!summary} tone="green" />
        <Stat label="Failed sign-ins today" value={summary?.failedToday} loading={!summary} tone="red" />
        <Stat label="Sales staff activity today" value={summary?.salesToday ?? 0} loading={!summary} tone="amber" />
      </div>

      {userId && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-[#d9de4f] bg-[#eef36b]/25 px-4 py-3 text-sm text-[var(--ink)]">
          <span>
            Showing the activity of <span className="font-bold">{userName}</span> only.
          </span>
          <button
            type="button"
            onClick={() => setParams({}, { replace: true })}
            className="inline-flex items-center gap-1 font-bold underline underline-offset-2"
          >
            <PiXBold aria-hidden /> Show everyone
          </button>
        </div>
      )}

      <Toolbar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search name, email or activity" />
        <Select
          value={role}
          onChange={(v) => setRole(v as typeof role)}
          options={[{ value: 'all', label: 'All roles' }, { value: 'SALES', label: 'Sales staff (all)' }, ...ROLES.map((r) => ({ value: r.value, label: r.label }))]}
        />
        <Select
          value={category}
          onChange={(v) => setCategory(v as typeof category)}
          options={[{ value: 'all', label: 'All activity' }, ...CATEGORIES]}
        />
        <label className="flex items-center gap-2 text-sm text-[var(--muted)]">
          From
          <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={dateField} aria-label="From date" />
        </label>
        <label className="flex items-center gap-2 text-sm text-[var(--muted)]">
          To
          <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={dateField} aria-label="To date" />
        </label>
        {filtered && (
          <Button variant="ghost" onClick={clear}>
            Clear
          </Button>
        )}
      </Toolbar>

      <div className="activity-log">
        <DataTable
          columns={columns}
          rows={data?.items ?? []}
          rowKey={(e) => e.id}
          loading={isLoading}
          failed={isError}
          onRetry={() => void refetch()}
          stale={isPlaceholderData}
          empty={filtered ? 'No activity matches.' : 'No activity yet.'}
          paging={{ page, pageSize: data?.pageSize ?? 20, total: data?.total ?? 0, onPage: setPage }}
        />
      </div>
    </AppShell>
  );
}
