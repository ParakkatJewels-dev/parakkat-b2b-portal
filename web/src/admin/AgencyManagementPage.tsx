import { type FormEvent, useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from '../lib/router';
import { AppShell } from '../components/layout/AppShell';
import { PageHeader } from '../components/ui/kit';
import { Icons } from '../components/layout/icons';
import { Pagination } from '../components/ui/Pagination';
import { SkeletonLines, SkeletonRows } from '../components/ui/Skeleton';
import { useDebounced, usePage } from '../hooks/usePage';
import * as adminApi from '../api/admin.api';
import { useStaffRole } from '../hooks/useStaffRole';
import type { Agency } from '../types/admin';
import { formatPaymentTerms } from '../shared/format';
import * as agentsApi from '../api/agents.api';
import { AgentCreditLimitsModal } from '../shared/AgentCreditLimitsModal';
import { AlertMessage } from '../components/ui/AlertMessage';
import { CreateAgencyForm } from './CreateAgencyForm';
import { PENDING_STATES, usePendingRegistrations } from '../hooks/usePendingRegistrations';

type Tab = 'agencies' | 'pending';

export function AgencyManagementPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'agencies';
  const [showCreate, setShowCreate] = useState(params.get('action') === 'create');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (params.get('action') === 'create') setShowCreate(true);
  }, [params]);

  const pendingCount = usePendingRegistrations();
  function setTab(t: Tab) {
    setParams(t === 'agencies' ? {} : { tab: t });
  }

  return (
    <AppShell title="Agency Management">
      <PageHeader title="Agency Management" subtitle="Agencies, their credit terms and new registrations." />
      {showCreate && (
        <CreateAgencyForm
          onClose={() => {
            setShowCreate(false);
            setParams(tab === 'agencies' ? {} : { tab });
          }}
        />
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-xl bg-slate-100 dark:bg-slate-900/60 border border-slate-200/40 dark:border-slate-800/40 p-0.5 text-sm">
          <button onClick={() => setTab('agencies')} className={`rounded-lg px-4 py-2 transition-all ${tab === 'agencies' ? 'bg-white dark:bg-slate-800 font-bold text-slate-800 dark:text-white shadow-xs' : 'text-slate-550 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-300'}`}>
            Agencies
          </button>
          <button onClick={() => setTab('pending')} className={`rounded-lg px-4 py-2 transition-all ${tab === 'pending' ? 'bg-white dark:bg-slate-800 font-bold text-slate-800 dark:text-white shadow-xs' : 'text-slate-550 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-300'}`}>
            Pending Registrations
            {pendingCount > 0 && (
              <span className="ml-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#d93036] px-1.5 text-[11px] font-bold tabular-nums text-white">{pendingCount}</span>
            )}
          </button>
        </div>
        {(
          <button onClick={() => setShowCreate(true)} className="flex h-11 items-center gap-1.5 rounded-full bg-[var(--primary)] px-5 text-sm font-bold text-[var(--on-primary)] transition-all hover:bg-[var(--primary-hover)] active:scale-95">
            <Icons.agencies className="h-4 w-4" /> Create Agency
          </button>
        )}
      </div>

      <AlertMessage message={error} onClose={() => setError(null)} />

      {tab === 'agencies' ? <AgenciesTab onError={setError} /> : <PendingTab onError={setError} />}
    </AppShell>
  );
}

function StatusBadge({ status }: { status: string }) {
  const cls = status === 'ACTIVE'
    ? 'bg-green-50 dark:bg-green-950/40 text-green-700 dark:text-green-400'
    : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-400';
  return <span className={`rounded-lg px-2.5 py-0.5 text-xs font-semibold ${cls}`}>{status}</span>;
}

function extractError(err: unknown): string {
  return (err as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'Action failed';
}

type StatusFilter = 'all' | 'ACTIVE' | 'SUSPENDED';
type TypeFilter = 'all' | 'standard' | 'independent';

function AgenciesTab({ onError }: { onError: (m: string | null) => void }) {
  const queryClient = useQueryClient();
  const [confirmDelete, setConfirmDelete] = useState<Agency | null>(null);
  const [editingCommercial, setEditingCommercial] = useState<Agency | null>(null);
  const [creditAgency, setCreditAgency] = useState<Agency | null>(null);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  // Row menus are fixed on screen under their button, so a horizontally scrolling table never clips them.
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null);

  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(searchParams.get('search') ?? '');

  useEffect(() => {
    const q = searchParams.get('search');
    if (q != null) {
      setSearch(q);
    }
  }, [searchParams]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const settledSearch = useDebounced(search.trim());
  const [page, setPage] = usePage(`${statusFilter} ${typeFilter} ${settledSearch}`);
  const query: adminApi.AgencyListQuery = {
    page,
    search: settledSearch || undefined,
    status: statusFilter === 'all' ? undefined : statusFilter,
    type: typeFilter === 'all' ? undefined : typeFilter,
  };
  const { data, isLoading, isError, isPlaceholderData } = useQuery({
    queryKey: ['agencies', query],
    queryFn: () => adminApi.listAgencies(query),
    placeholderData: keepPreviousData,
  });
  const agencies = data?.items ?? [];

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['agencies'] });
    queryClient.invalidateQueries({ queryKey: ['admin-summary'] });
  };
  const run = (fn: () => Promise<unknown>) => {
    onError(null);
    fn().then(invalidate).catch((e) => onError(extractError(e)));
  };

  const filtersActive = statusFilter !== 'all' || typeFilter !== 'all' || search.trim().length > 0;

  return (
    <div>
      {activeMenuId && (
        <div
          className="fixed inset-0 z-40 cursor-default"
          onClick={() => setActiveMenuId(null)}
          onWheel={() => setActiveMenuId(null)}
          onTouchMove={() => setActiveMenuId(null)}
        />
      )}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, GSTIN, email, phone…"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none transition-all"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 transition-all"
        >
          <option value="all">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="SUSPENDED">Suspended</option>
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 transition-all"
        >
          <option value="all">All types</option>
          <option value="standard">Standard</option>
          <option value="independent">Independent</option>
        </select>
        {filtersActive && (
          <button
            onClick={() => {
              setSearch('');
              setStatusFilter('all');
              setTypeFilter('all');
            }}
            className="rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2 text-sm text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors"
          >
            Clear
          </button>
        )}
      </div>

      {data && (
        <p className="mb-2 text-xs text-slate-400">
          {data.total} {data.total === 1 ? 'agency' : 'agencies'}
        </p>
      )}

      <div aria-busy={isPlaceholderData} className={`overflow-x-auto rounded-xl border border-slate-200/50 bg-white dark:border-slate-800/40 dark:bg-slate-900/30 shadow-xs transition-opacity ${isPlaceholderData ? 'opacity-60' : ''}`}>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs uppercase tracking-wider text-slate-405 dark:text-slate-500">
            <th className="px-4 py-3">Agency</th>
            <th className="px-4 py-3">GSTIN</th>
            <th className="px-4 py-3">Contact</th>
            <th className="px-4 py-3">Status</th>
            <th className="px-4 py-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/40">
          {isLoading && <SkeletonRows rows={6} cols={5} />}
          {agencies.map((a) => (
            <tr key={a.id} className="border-b border-slate-100 dark:border-slate-800/20 hover:bg-slate-50/50 dark:hover:bg-slate-900/10 transition-colors">
              <td className="px-4 py-3 font-semibold text-slate-800 dark:text-slate-200">
                <div className="flex items-center gap-2">
                  <Link to={`/admin/agencies/${a.id}`} className="text-blue-600 dark:text-blue-400 font-bold hover:underline">
                    {a.legalName}
                  </Link>
                  {a.isIndependent && (
                    <span className="rounded-lg bg-indigo-50 dark:bg-indigo-950/40 px-2 py-0.5 text-[9px] font-extrabold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">
                      Independent
                    </span>
                  )}
                </div>
              </td>
              <td className="px-4 py-3 font-mono text-xs text-slate-500 dark:text-slate-400">
                {a.isIndependent ? <span className="text-slate-400 dark:text-slate-500 font-sans italic">N/A (Aadhaar Only)</span> : a.gstin}
              </td>
              <td className="px-4 py-3 text-slate-500 dark:text-slate-400">{a.contactEmail}</td>
              <td className="px-4 py-3"><StatusBadge status={a.status} /></td>
              <td className="px-4 py-3">
                <div className="relative flex justify-end">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const rect = e.currentTarget.getBoundingClientRect();
                      setMenuPos({ top: rect.bottom + 4, right: window.innerWidth - rect.right });
                      setActiveMenuId(activeMenuId === a.id ? null : a.id);
                    }}
                    aria-label="Agency actions"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--field-border)] text-[var(--ink)] transition-colors hover:bg-[var(--inner)]"
                  >
                    <Icons.dots className="h-4 w-4" />
                  </button>
                  {activeMenuId === a.id && (
                    <div style={menuPos ?? undefined} className="row-menu fixed w-48 rounded-xl border border-[var(--field-border)] bg-[var(--surface)] p-2 shadow-xl z-50 animate-pop-in space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveMenuId(null);
                          setEditingCommercial(a);
                        }}
                        className="w-full text-left px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900 rounded-lg transition-colors"
                      >
                        Commercials
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveMenuId(null);
                          setCreditAgency(a);
                        }}
                        className="text-[var(--ink)]"
                      >
                        Agent credit limits
                      </button>
                      {a.status === 'ACTIVE' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveMenuId(null);
                            run(() => adminApi.suspendAgency(a.id));
                          }}
                          className="w-full text-left px-2.5 py-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/20 rounded-lg transition-colors"
                        >
                          Suspend
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveMenuId(null);
                            run(() => adminApi.reactivateAgency(a.id));
                          }}
                          className="w-full text-left px-2.5 py-1.5 text-xs font-semibold text-green-600 dark:text-green-400 hover:bg-green-50 dark:hover:bg-green-950/20 rounded-lg transition-colors"
                        >
                          Activate
                        </button>
                      )}
                      <div className="border-t border-slate-100 dark:border-slate-900 my-1" />
                      <button
                        type="button"
                        onClick={() => {
                          setActiveMenuId(null);
                          setConfirmDelete(a);
                        }}
                        className="w-full text-left px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-lg transition-colors"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              </td>
            </tr>
          ))}
          {!isLoading && agencies.length === 0 && (
            <tr>
              <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                {isError ? 'Agencies could not be loaded.' : filtersActive ? 'No agencies match your filters.' : 'No agencies yet.'}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      </div>
      {data && <Pagination page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}

      {confirmDelete && (
        <Modal title="Delete agency" onClose={() => setConfirmDelete(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-350">
            Delete <strong>{confirmDelete.legalName}</strong>? This is only allowed if the agency has no bookings,
            invoices, or payments. This cannot be undone.
          </p>
          <div className="mt-5 flex justify-end gap-2.5">
            <button onClick={() => setConfirmDelete(null)} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">Cancel</button>
            <button
              onClick={() => {
                run(() => adminApi.deleteAgency(confirmDelete.id));
                setConfirmDelete(null);
              }}
              className="rounded-lg bg-red-600 hover:bg-red-700 px-4 py-2 text-sm font-bold text-white shadow-xs active:scale-95 transition-all"
            >
              Delete
            </button>
          </div>
        </Modal>
      )}

      {editingCommercial && (
        <ManageCommercialModal
          agency={editingCommercial}
          onClose={() => setEditingCommercial(null)}
          onError={onError}
        />
      )}

      {creditAgency && <AgencyAgentsCreditPicker agency={creditAgency} onClose={() => setCreditAgency(null)} />}
    </div>
  );
}

/** Lists one agency's agents; picking one opens that agent's per-property credit limits. */
function AgencyAgentsCreditPicker({ agency, onClose }: { agency: Agency; onClose: () => void }) {
  const { data: agents = [], isLoading } = useQuery({ queryKey: ['agents-all'], queryFn: agentsApi.listAllAgents });
  const [picked, setPicked] = useState<agentsApi.Agent | null>(null);
  const mine = agents.filter((ag) => ag.agencyId === agency.id);

  if (picked) {
    return <AgentCreditLimitsModal agentId={picked.id} agentLabel={picked.name || picked.email} onClose={() => setPicked(null)} />;
  }
  return (
    <Modal title={`Agent credit limits · ${agency.legalName}`} onClose={onClose}>
      <p className="mb-3 text-sm text-[var(--muted)]">Pick an agent to set how much they can owe on credit at each property.</p>
      {isLoading && <SkeletonLines rows={3} />}
      {!isLoading && mine.length === 0 && <p className="py-4 text-center text-sm text-[var(--muted)]">This agency has no agents yet.</p>}
      <div className="space-y-2">
        {mine.map((ag) => (
          <button
            key={ag.id}
            type="button"
            onClick={() => setPicked(ag)}
            className="flex w-full items-center justify-between rounded-xl border border-[var(--field-border)] bg-[var(--inner)] px-4 py-3 text-left transition-colors hover:border-[var(--field-border-focus)]"
          >
            <span>
              <span className="block text-sm text-[var(--ink)]">{ag.name || ag.email}</span>
              {ag.name && <span className="block text-xs text-[var(--muted)]">{ag.email}</span>}
            </span>
            <span className="text-xs text-[var(--muted)]">Set limits →</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

/** Waiting for the admin first, then waiting for sales, then approved ones still being set up. */
function pendingRank(app: { lifecycleState: string; reviewChecklist?: { SALES_VERIFIED?: unknown } | null }): number {
  if (app.lifecycleState === 'APPROVED' || app.lifecycleState === 'COMMERCIAL_CONFIGURATION') return 2;
  return app.reviewChecklist?.SALES_VERIFIED ? 0 : 1;
}

function PendingTab({ onError }: { onError: (m: string | null) => void }) {
  const staffRole = useStaffRole();
  const queryClient = useQueryClient();
  const [page, setPage] = usePage();
  const { data, isLoading } = useQuery({
    queryKey: ['applications', 'PENDING', page],
    queryFn: () => adminApi.listApplications(PENDING_STATES, page),
    placeholderData: keepPreviousData,
  });
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['applications'] });
    queryClient.invalidateQueries({ queryKey: ['agencies'] });
    queryClient.invalidateQueries({ queryKey: ['admin-summary'] });
  };
  const run = (fn: () => Promise<unknown>) => {
    onError(null);
    fn().then(invalidate).catch((e) => onError(extractError(e)));
  };

  return (
    <>
    <div className="overflow-x-auto rounded-xl border border-slate-200/50 bg-white dark:border-slate-800/40 dark:bg-slate-900/30 shadow-xs">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs uppercase tracking-wider text-slate-405 dark:text-slate-500">
            <th className="px-4 py-3">Agency name</th>
            <th className="px-4 py-3">Representative</th>
            <th className="px-4 py-3">Contact</th>
            <th className="px-4 py-3">Date</th>
            <th className="px-4 py-3">Application status</th>
            <th className="px-4 py-3 text-right">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/40">
          {isLoading && <SkeletonRows rows={5} cols={6} />}
          {/* Approved by sales first: those wait only for the admin's final approval. */}
          {[...(data?.items ?? [])].sort((a, b) => pendingRank(a) - pendingRank(b)).map((app) => (
            <tr key={app.id} className="border-b border-slate-100 dark:border-slate-800/20 hover:bg-slate-50/50 dark:hover:bg-slate-900/10 transition-colors">
              <td className="px-4 py-3 font-semibold text-slate-800 dark:text-slate-200">
                <div className="flex items-center gap-2">
                  <span className="flex flex-col">
                    <span>{app.legalName ?? '—'}</span>
                    {app.tradeName && app.tradeName !== app.legalName && <span className="text-xs font-normal text-slate-500 dark:text-slate-400">{app.tradeName}</span>}
                  </span>
                  {app.isIndependent && (
                    <span className="rounded-lg bg-indigo-50 dark:bg-indigo-950/40 px-2 py-0.5 text-[9px] font-extrabold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">
                      Independent
                    </span>
                  )}
                </div>
              </td>
              <td className="px-4 py-3">
                <span className="block font-semibold text-slate-800 dark:text-slate-200">{app.repName ?? '—'}</span>
                {app.repDesignation && <span className="block text-xs text-slate-500 dark:text-slate-400">{app.repDesignation}</span>}
              </td>
              <td className="px-4 py-3">
                {app.repMobile ? <a href={`tel:${app.repMobile}`} className="block tabular-nums text-slate-800 hover:underline dark:text-slate-200">{app.repMobile}</a> : <span className="block text-slate-400">—</span>}
                {(app.businessContactEmail ?? app.repEmail) && (
                  <a href={`mailto:${app.businessContactEmail ?? app.repEmail}`} className="block text-xs text-slate-500 hover:underline dark:text-slate-400">{app.businessContactEmail ?? app.repEmail}</a>
                )}
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-slate-500 dark:text-slate-400">
                {new Date(app.submittedAt ?? app.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
              </td>
              <td className="px-4 py-3">
                {app.lifecycleState === 'APPROVED' || app.lifecycleState === 'COMMERCIAL_CONFIGURATION' ? (
                  <span className="w-fit rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-bold text-sky-700 dark:bg-sky-950/40 dark:text-sky-400">
                    {app.lifecycleState === 'APPROVED' ? 'Approved · set up terms' : 'Terms set · waiting for agreement'}
                  </span>
                ) : app.reviewChecklist?.SALES_VERIFIED ? (
                  <span className="inline-flex flex-col">
                    <span className="w-fit rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">{staffRole ? 'Approved · sent to admin' : 'Sales approved · needs your approval'}</span>
                    <span className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">by {app.reviewChecklist.SALES_VERIFIED.byName ?? 'sales'}</span>
                  </span>
                ) : (
                  <span className="w-fit rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">Waiting for sales approval</span>
                )}
              </td>
              <td className="px-4 py-3">
                <div className="flex justify-end gap-2">
                  <Link to={`/admin/applications/${app.id}`} className="inline-flex h-10 items-center rounded-full bg-[var(--primary)] px-5 text-sm font-bold text-[var(--on-primary)] transition-colors hover:bg-[var(--primary-hover)]">Review</Link>
                  {!staffRole && (app.lifecycleState === 'VERIFICATION' || app.lifecycleState === 'REVIEW') && <button onClick={() => { setRejectId(app.id); setReason(''); }} className="inline-flex h-10 items-center rounded-full border border-red-200 bg-white px-5 text-sm font-bold text-red-600 transition-colors hover:bg-red-50 dark:border-red-900/50 dark:bg-slate-950 dark:text-red-400 dark:hover:bg-red-950/20">Reject</button>}
                </div>
              </td>
            </tr>
          ))}
          {data?.items.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500">No pending registrations.</td></tr>}
        </tbody>
      </table>

      {rejectId && (
        <Modal title="Reject registration" onClose={() => setRejectId(null)}>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason for rejection (required)"
            rows={3}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 outline-none transition-all"
          />
          <div className="mt-5 flex justify-end gap-2.5">
            <button onClick={() => setRejectId(null)} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">Cancel</button>
            <button
              disabled={reason.trim().length < 3}
              onClick={() => {
                run(() => adminApi.reject(rejectId, reason.trim()));
                setRejectId(null);
              }}
              className="rounded-lg bg-red-600 hover:bg-red-700 px-4 py-2 text-sm font-bold text-white shadow-xs active:scale-95 transition-all disabled:opacity-50"
            >
              Reject
            </button>
          </div>
        </Modal>
      )}
    </div>
    {data && <Pagination page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
    </>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/40 dark:bg-slate-950/60 backdrop-blur-xs" onClick={onClose} />
      <div className="modal-text relative w-full max-w-md rounded-2xl border border-slate-200/50 dark:border-slate-800/40 bg-white dark:bg-slate-950 p-6 shadow-xl">
        <h3 className="mb-4 text-[22px] font-bold leading-tight text-slate-850 dark:text-white">{title}</h3>
        {children}
      </div>
    </div>
  );
}

function ManageCommercialModal({
  agency,
  onClose,
  onError,
}: {
  agency: Agency;
  onClose: () => void;
  onError: (m: string | null) => void;
}) {
  const queryClient = useQueryClient();
  const { data: tiers } = useQuery({ queryKey: ['tiers'], queryFn: adminApi.listTiers });

  const { data: detail, isLoading } = useQuery({
    queryKey: ['agency', agency.id],
    queryFn: () => adminApi.getAgencyById(agency.id),
  });

  const [selectedTier, setSelectedTier] = useState('A');

  useEffect(() => {
    if (detail?.commercialConfigurations?.[0]) {
      setSelectedTier(detail.commercialConfigurations[0].tier);
    }
  }, [detail]);

  const mutation = useMutation({
    mutationFn: () => adminApi.updateAgencyCommercialConfig(agency.id, selectedTier),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['agencies'] });
      onClose();
    },
    onError: (e) => onError(extractError(e)),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    onError(null);
    mutation.mutate();
  }

  const currentTier = detail?.commercialConfigurations?.[0];

  return (
    <Modal title="Manage Agency Commercials" onClose={onClose}>
      {isLoading ? (
        <SkeletonLines rows={5} />
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div>
            <p className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">Agency</p>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 mt-0.5">{agency.legalName}</p>
          </div>

          {currentTier && (
            <div className="rounded-xl bg-slate-50/50 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-800/65 p-3.5 text-xs text-slate-600 dark:text-slate-400 space-y-2">
              <p className="font-bold text-slate-750 dark:text-slate-200 text-sm mb-2 border-b border-slate-200/60 dark:border-slate-800/60 pb-1">Current Configuration</p>
              <p className="flex justify-between"><span>Tier:</span> <span className="font-semibold text-slate-800 dark:text-white">{currentTier.tier}</span></p>
              <p className="flex justify-between"><span>Payment Mode:</span> <span className="font-semibold text-slate-800 dark:text-white">{currentTier.paymentMode}</span></p>
              <p className="flex justify-between"><span>Credit Limit:</span> <span className="font-semibold text-slate-800 dark:text-white">₹{Number(currentTier.creditLimit).toLocaleString()}</span></p>
              <p className="flex justify-between"><span>Payment Terms:</span> <span className="font-semibold text-slate-800 dark:text-white">{formatPaymentTerms(currentTier.paymentTerms)}</span></p>
              <p className="flex justify-between"><span>Markup:</span> <span className="font-semibold text-slate-800 dark:text-white">{currentTier.markupPct}%</span></p>
            </div>
          )}

          <label className="block text-sm space-y-1.5">
            <span className="font-semibold text-slate-700 dark:text-slate-350">Select New Tier</span>
            <select
              value={selectedTier}
              onChange={(e) => setSelectedTier(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 transition-all"
              required
            >
              {tiers && Object.keys(tiers).map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
              {!tiers && <option value="A">A</option>}
            </select>
          </label>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800/40 mt-4">
            <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-semibold text-slate-750 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">Cancel</button>
            <button type="submit" disabled={mutation.isPending} className="rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2 text-sm font-bold text-white shadow-xs active:scale-95 transition-all disabled:opacity-50">
              {mutation.isPending ? 'Updating…' : 'Update Commercials'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
