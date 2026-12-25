import { type FormEvent, useEffect, useRef, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PiBriefcaseBold,
  PiCalendarCheckBold,
  PiDotsThreeVerticalBold,
  PiEyeBold,
  PiKeyBold,
  PiPauseCircleBold,
  PiPlayCircleBold,
  PiTrashBold,
  PiWarningBold,
} from 'react-icons/pi';
import { Link, useNavigate, useSearchParams } from '../lib/router';
import { AppShell } from '../components/layout/AppShell';
import { PageHeader } from '../components/ui/kit';
import { Icons } from '../components/layout/icons';
import { Pagination } from '../components/ui/Pagination';
import { SkeletonLines, SkeletonRows } from '../components/ui/Skeleton';
import { useDebounced, usePage } from '../hooks/usePage';
import * as adminApi from '../api/admin.api';
import type { Agency } from '../types/admin';
import { formatPaymentTerms } from '../shared/format';
import { AlertMessage } from '../components/ui/AlertMessage';
import { CreateAgencyForm } from './CreateAgencyForm';
import { PENDING_STATES, usePendingRegistrations } from '../hooks/usePendingRegistrations';
import { PASSWORD_MIN, suggestPassword } from '../shared/password';
import { MENU_BUTTON, MENU_DANGER, MENU_ITEM, MENU_NEUTRAL, MENU_PANEL, StatusBadge } from './rowMenu';
import type { ApplicationListItem } from '../types/admin';
import { AgencyDetailsModal } from './AgencyDetailsModal';

type Tab = 'agencies' | 'pending' | 'rejected';

export function AgencyManagementPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'agencies';
  const [showCreate, setShowCreate] = useState(params.get('action') === 'create');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (params.get('action') === 'create') setShowCreate(true);
  }, [params]);

  const pendingCount = usePendingRegistrations(false);
  function setTab(t: Tab) {
    setParams(t === 'agencies' ? {} : { tab: t });
  }

  return (
    <AppShell title="Agency Management">
      <PageHeader title="Agency Management" subtitle="Agencies, their terms and new registrations." />
      {showCreate && (
        <CreateAgencyForm
          onClose={() => {
            setShowCreate(false);
            setParams(tab === 'agencies' ? {} : { tab });
          }}
        />
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex max-w-full overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden rounded-xl bg-slate-100 dark:bg-slate-900/60 border border-slate-200/40 dark:border-slate-800/40 p-0.5 text-sm">
          <button onClick={() => setTab('agencies')} className={`shrink-0 rounded-lg px-4 py-2 transition-all ${tab === 'agencies' ? 'bg-white dark:bg-slate-800 font-bold text-slate-800 dark:text-white shadow-xs' : 'text-slate-550 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-300'}`}>
            Agencies
          </button>
          <button onClick={() => setTab('pending')} className={`shrink-0 rounded-lg px-4 py-2 transition-all ${tab === 'pending' ? 'bg-white dark:bg-slate-800 font-bold text-slate-800 dark:text-white shadow-xs' : 'text-slate-550 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-300'}`}>
            Pending Registrations
            {pendingCount > 0 && (
              <span className="ml-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#d93036] px-1.5 text-[11px] font-bold tabular-nums text-white">{pendingCount}</span>
            )}
          </button>
          <button onClick={() => setTab('rejected')} className={`shrink-0 rounded-lg px-4 py-2 transition-all ${tab === 'rejected' ? 'bg-white dark:bg-slate-800 font-bold text-slate-800 dark:text-white shadow-xs' : 'text-slate-550 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-300'}`}>
            Rejected
          </button>
        </div>
        {(
          <button onClick={() => setShowCreate(true)} className="flex h-11 items-center gap-1.5 rounded-full bg-[var(--primary)] px-5 text-sm font-bold text-[var(--on-primary)] transition-all hover:bg-[var(--primary-hover)] active:scale-95">
            <Icons.agencies className="h-4 w-4" /> Create Agency
          </button>
        )}
      </div>

      <AlertMessage message={error} onClose={() => setError(null)} />

      {tab === 'agencies' ? <AgenciesTab onError={setError} /> : tab === 'rejected' ? <RejectedTab independent={false} /> : <PendingTab onError={setError} independent={false} />}
    </AppShell>
  );
}

/** Registrations that were rejected: who they were, why, when and by whom. */
export function RejectedTab({ independent }: { independent: boolean }) {
  const [search, setSearch] = useState('');
  const settledSearch = useDebounced(search.trim());
  const [page, setPage] = usePage(settledSearch);
  const { data, isLoading } = useQuery({
    queryKey: ['applications', 'REJECTED', independent, page, settledSearch],
    queryFn: () => adminApi.listApplications('REJECTED', page, 20, settledSearch || undefined, independent),
    placeholderData: keepPreviousData,
  });
  const date = (iso?: string | null) =>
    iso ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-80 lg:w-96">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or GSTIN"
            className="h-11 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-800 dark:bg-slate-950 dark:text-white"
          />
        </div>
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-200/50 bg-white dark:border-slate-800/40 dark:bg-slate-900/30 shadow-xs">
        <table className="agency-table w-full text-base">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs uppercase tracking-wider text-slate-405 dark:text-slate-500">
              <th className="px-4 py-3">{independent ? 'Agent name' : 'Agency name'}</th>
              <th className="px-4 py-3">Representative</th>
              <th className="px-4 py-3">Contact</th>
              <th className="px-4 py-3">Reason</th>
              <th className="px-4 py-3">Rejected</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && <tr><td colSpan={6} className="px-4 py-6"><SkeletonLines /></td></tr>}
            {data?.items.map((app) => (
              <tr key={app.id} className="border-b border-slate-100 align-top last:border-0 dark:border-slate-800/60">
                <td className="px-4 py-3">
                  <div className="font-semibold text-slate-900 dark:text-white">{app.legalName ?? 'Unnamed'}</div>
                  {app.tradeName && <div className="text-sm text-slate-500 dark:text-slate-400">{app.tradeName}</div>}
                  {app.isIndependent && <div className="text-sm text-slate-500 dark:text-slate-400">Independent agent</div>}
                </td>
                <td className="px-4 py-3">
                  <div className="text-slate-800 dark:text-slate-200">{app.repName ?? '—'}</div>
                  {app.repDesignation && <div className="text-sm text-slate-500 dark:text-slate-400">{app.repDesignation}</div>}
                </td>
                <td className="px-4 py-3">
                  <div className="text-slate-800 dark:text-slate-200">{app.repMobile ?? '—'}</div>
                  <div className="text-sm text-slate-500 dark:text-slate-400">{app.businessContactEmail ?? app.repEmail ?? ''}</div>
                </td>
                <td className="max-w-xs px-4 py-3">
                  <div className="whitespace-pre-line text-slate-800 dark:text-slate-200">{app.decisionReason ?? '—'}</div>
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  <span className="inline-flex w-fit rounded-full border border-red-300 bg-red-50 px-2.5 py-0.5 text-[13px] font-semibold text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">Rejected</span>
                  <div className="mt-1 text-sm text-slate-600 dark:text-slate-400">{date(app.decidedAt)}</div>
                  {app.decidedByName && <div className="text-sm text-slate-500 dark:text-slate-400">by {app.decidedByName}</div>}
                </td>
                <td className="px-4 py-3">
                  <div className="flex justify-end">
                    <Link to={`/admin/applications/${app.id}`} className={MENU_BUTTON} aria-label="View registration" title="View registration">
                      <PiEyeBold className="h-5 w-5" />
                    </Link>
                  </div>
                </td>
              </tr>
            ))}
            {data?.items.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500">No rejected registrations.</td></tr>}
          </tbody>
        </table>
      </div>
      {data && <Pagination page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
    </>
  );
}

function extractError(err: unknown): string {
  return (err as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'Action failed';
}


/** The Agencies tab lists active agencies; the Suspended tab, suspended ones (to reactivate them). */
type StatusFilter = 'all' | 'ACTIVE' | 'SUSPENDED';

/** Approved partners. Agency Management lists agencies; Agent Management lists independent agents with the same table. */
export function AgenciesTab({ onError, independent = false }: { onError: (m: string | null) => void; independent?: boolean }) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const status = statusFilter === 'all' ? undefined : statusFilter;
  const queryClient = useQueryClient();
  const [confirmDelete, setConfirmDelete] = useState<Agency | null>(null);
  const [editingCommercial, setEditingCommercial] = useState<Agency | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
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
  const settledSearch = useDebounced(search.trim());
  const [page, setPage] = usePage(`${status} ${settledSearch}`);
  const query: adminApi.AgencyListQuery = {
    page,
    search: settledSearch || undefined,
    status,
    type: independent ? 'independent' : 'standard',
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

  const filtersActive = statusFilter !== 'all' || search.trim().length > 0;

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
        <div className="relative w-full sm:w-80 lg:w-96">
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
        {filtersActive && (
          <button
            onClick={() => {
              setSearch('');
              setStatusFilter('all');
            }}
            className="rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2 text-sm text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors"
          >
            Clear
          </button>
        )}
      </div>

      <div aria-busy={isPlaceholderData} className={`overflow-x-auto rounded-xl border border-slate-200/50 bg-white dark:border-slate-800/40 dark:bg-slate-900/30 shadow-xs transition-opacity ${isPlaceholderData ? 'opacity-60' : ''}`}>
      <table className="agency-table w-full text-base">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs uppercase tracking-wider text-slate-405 dark:text-slate-500">
            <th className="px-4 py-3">{independent ? 'Agent' : 'Agency'}</th>
            <th className="px-4 py-3">Representative</th>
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
                    {a.application?.tradeName || a.legalName}
                  </Link>
                  {a.isIndependent && (
                    <span className="rounded-lg bg-indigo-50 dark:bg-indigo-950/40 px-2 py-0.5 text-xs font-bold text-indigo-600 dark:text-indigo-400">
                      Independent
                    </span>
                  )}
                </div>
                {a.application?.tradeName && a.application.tradeName !== a.legalName && (
                  <div className="mt-0.5 text-sm font-normal text-slate-500 dark:text-slate-400">Legal name: {a.legalName}</div>
                )}
              </td>
              <td className="px-4 py-3">
                {a.application?.repName ? (
                  <>
                    <div className="font-semibold text-slate-800 dark:text-slate-200">{a.application.repName}</div>
                    {a.application.repDesignation && <div className="text-sm text-slate-500 dark:text-slate-400">{a.application.repDesignation}</div>}
                  </>
                ) : <span className="text-slate-400">—</span>}
              </td>
              <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                <div>{a.contactPhone || '—'}</div>
                <div className="text-sm text-slate-500 dark:text-slate-400 break-all">{a.contactEmail}</div>
              </td>
              <td className="px-4 py-3"><StatusBadge status={a.status} /></td>
              <td className="px-4 py-3">
                <div className="relative flex justify-end">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const rect = e.currentTarget.getBoundingClientRect();
                      setMenuPos({ top: rect.bottom + 6, right: window.innerWidth - rect.right });
                      setActiveMenuId(activeMenuId === a.id ? null : a.id);
                    }}
                    aria-label="Agency actions"
                    aria-expanded={activeMenuId === a.id}
                    className={MENU_BUTTON}
                  >
                    <PiDotsThreeVerticalBold className="h-5 w-5" />
                  </button>
                  {activeMenuId === a.id && (
                    <div
                      role="menu"
                      style={menuPos ?? undefined}
                      className={MENU_PANEL}
                    >
                      <button type="button" role="menuitem" onClick={() => { setActiveMenuId(null); setViewingId(a.id); }} className={`${MENU_ITEM} ${MENU_NEUTRAL}`}>
                        <PiEyeBold className="h-5 w-5" /> View details
                      </button>
                      <Link to={`/admin/bookings?agency=${a.id}&name=${encodeURIComponent(a.legalName)}`} role="menuitem" onClick={() => setActiveMenuId(null)} className={`${MENU_ITEM} ${MENU_NEUTRAL}`}>
                        <PiCalendarCheckBold className="h-5 w-5" /> View bookings
                      </Link>
                      <button type="button" role="menuitem" onClick={() => { setActiveMenuId(null); setEditingCommercial(a); }} className={`${MENU_ITEM} ${MENU_NEUTRAL}`}>
                        <PiBriefcaseBold className="h-5 w-5" /> Commercials
                      </button>
                      {a.status === 'ACTIVE' ? (
                        <button type="button" role="menuitem" onClick={() => { setActiveMenuId(null); run(() => adminApi.suspendAgency(a.id)); }} className={`${MENU_ITEM} text-amber-600 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/30`}>
                          <PiPauseCircleBold className="h-5 w-5" /> Suspend
                        </button>
                      ) : (
                        <button type="button" role="menuitem" onClick={() => { setActiveMenuId(null); run(() => adminApi.reactivateAgency(a.id)); }} className={`${MENU_ITEM} text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/30`}>
                          <PiPlayCircleBold className="h-5 w-5" /> Activate
                        </button>
                      )}
                      <button type="button" role="menuitem" onClick={() => { setActiveMenuId(null); setConfirmDelete(a); }} className={`${MENU_ITEM} ${MENU_DANGER}`}>
                        <PiTrashBold className="h-5 w-5" /> Delete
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
                {isError ? 'Could not be loaded.' : filtersActive ? 'Nothing matches your filters.' : independent ? 'No independent agents yet.' : status === 'SUSPENDED' ? 'No suspended agencies.' : 'No active agencies yet.'}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      </div>
      {data && <Pagination page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}

      {viewingId && <AgencyDetailsModal agencyId={viewingId} onClose={() => setViewingId(null)} />}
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

    </div>
  );
}

/** Waiting for the admin first, then waiting for sales, then approved ones still being set up. */
function pendingRank(app: { lifecycleState: string; reviewChecklist?: { SALES_VERIFIED?: unknown } | null }): number {
  if (app.lifecycleState === 'APPROVED' || app.lifecycleState === 'COMMERCIAL_CONFIGURATION') return 2;
  return app.reviewChecklist?.SALES_VERIFIED ? 0 : 1;
}

export function PendingTab({ independent }: { onError?: (m: string | null) => void; independent: boolean }) {
  const queryClient = useQueryClient();
  const [page, setPage] = usePage();
  const { data, isLoading } = useQuery({
    queryKey: ['applications', 'PENDING', independent, page],
    queryFn: () => adminApi.listApplications(PENDING_STATES, page, 20, undefined, independent),
    placeholderData: keepPreviousData,
  });
  const [loginFor, setLoginFor] = useState<ApplicationListItem | null>(null);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['applications'] });
    queryClient.invalidateQueries({ queryKey: ['agencies'] });
    queryClient.invalidateQueries({ queryKey: ['admin-summary'] });
  };

  return (
    <>
    <div className="overflow-x-auto rounded-xl border border-slate-200/50 bg-white dark:border-slate-800/40 dark:bg-slate-900/30 shadow-xs">
      <table className="agency-table w-full text-base">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs uppercase tracking-wider text-slate-405 dark:text-slate-500">
            <th className="px-4 py-3">{independent ? 'Agent name' : 'Agency name'}</th>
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
                    {app.tradeName && app.tradeName !== app.legalName && <span className="text-sm font-normal text-slate-500 dark:text-slate-400">{app.tradeName}</span>}
                  </span>
                  {app.isIndependent && (
                    <span className="rounded-lg bg-indigo-50 dark:bg-indigo-950/40 px-2 py-0.5 text-xs font-bold text-indigo-600 dark:text-indigo-400">
                      Independent
                    </span>
                  )}
                  {(app.duplicateCount ?? 0) > 0 && (
                    <span
                      title="Shares a phone, email, name, GSTIN or PAN with another registration, agency or login. Open it to see which."
                      className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-400"
                    >
                      <PiWarningBold aria-hidden className="-mt-0.5 mr-1 inline h-3 w-3" />Possible duplicate{(app.duplicateCount ?? 0) > 1 ? ` · ${app.duplicateCount}` : ''}
                    </span>
                  )}
                </div>
              </td>
              <td className="px-4 py-3">
                <span className="block font-semibold text-slate-800 dark:text-slate-200">{app.repName ?? '—'}</span>
                {app.repDesignation && <span className="block text-sm text-slate-500 dark:text-slate-400">{app.repDesignation}</span>}
              </td>
              <td className="px-4 py-3">
                {app.repMobile ? <a href={`tel:${app.repMobile}`} className="block tabular-nums text-slate-800 hover:underline dark:text-slate-200">{app.repMobile}</a> : <span className="block text-slate-400">—</span>}
                {(app.businessContactEmail ?? app.repEmail) && (
                  <a href={`mailto:${app.businessContactEmail ?? app.repEmail}`} className="block text-sm text-slate-500 hover:underline dark:text-slate-400">{app.businessContactEmail ?? app.repEmail}</a>
                )}
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-slate-700 dark:text-slate-300">
                {new Date(app.submittedAt ?? app.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
              </td>
              <td className="px-4 py-3">
                {/* Sales has verified it (or it is already approved): either way it now waits for the admin. */}
                {app.reviewChecklist?.NEEDS_INFO ? (
                  <span className="inline-flex flex-col">
                    <span className="w-fit rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[13px] font-semibold text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-400">
                      Needs information
                    </span>
                    <span className="mt-1 max-w-[16rem] truncate text-sm text-slate-500 dark:text-slate-400" title={app.reviewChecklist.NEEDS_INFO.reason}>
                      {app.reviewChecklist.NEEDS_INFO.reason}
                    </span>
                  </span>
                ) : app.reviewChecklist?.SALES_VERIFIED || app.lifecycleState === 'APPROVED' || app.lifecycleState === 'COMMERCIAL_CONFIGURATION' ? (
                  <span className="inline-flex flex-col">
                    <span className="w-fit rounded-full border border-sky-300 bg-sky-50 px-2.5 py-0.5 text-[13px] font-semibold text-sky-700 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-400">
                      Waiting for admin verification
                    </span>
                    {app.reviewChecklist?.SALES_VERIFIED && (
                      <span className="mt-1 text-sm text-slate-500 dark:text-slate-400">Verified by {app.reviewChecklist.SALES_VERIFIED.byName ?? 'sales'}</span>
                    )}
                  </span>
                ) : (
                  <span className="inline-block w-fit rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-[13px] font-semibold text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300">Waiting for sales approval</span>
                )}
              </td>
              <td className="px-4 py-3">
                <div className="flex justify-end">
                  <RowMenu
                    app={app}
                    onLogin={() => setLoginFor(app)}
                  />
                </div>
              </td>
            </tr>
          ))}
          {data?.items.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500">No pending registrations.</td></tr>}
        </tbody>
      </table>

      {loginFor && <LoginModal app={loginFor} onClose={() => setLoginFor(null)} onDone={invalidate} />}
    </div>
    {data && <Pagination page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
    </>
  );
}

/** The ⋮ button of a registration row and its menu: Review, Login & password. Rejecting is done inside the review. */
function RowMenu({ app, onLogin }: { app: ApplicationListItem; onLogin: () => void }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!pos) return;
    // A fixed menu would drift away from its row, so it closes on scroll or resize.
    const close = () => setPos(null);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [pos]);

  function toggle() {
    if (pos) return setPos(null);
    const r = button.current!.getBoundingClientRect();
    setPos({ top: r.bottom + 6, right: window.innerWidth - r.right });
  }

  // Same look as the Agencies tab menu: full-width rows split by lines.
  const item = MENU_ITEM;
  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={toggle}
        aria-label="Registration actions"
        aria-expanded={!!pos}
        className={MENU_BUTTON}
      >
        <PiDotsThreeVerticalBold className="h-5 w-5" />
      </button>
      {pos && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setPos(null)} />
          <div
            role="menu"
            style={{ top: pos.top, right: pos.right }}
            className={MENU_PANEL}
          >
            <button type="button" role="menuitem" onClick={() => { setPos(null); navigate(`/admin/applications/${app.id}`); }} className={`${item} ${MENU_NEUTRAL}`}>
              <PiEyeBold className="h-5 w-5" /> Review
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={!app.login}
              title={app.login ? undefined : 'The login is made when the registration is approved.'}
              onClick={() => { setPos(null); onLogin(); }}
              className={`${item} ${MENU_NEUTRAL} disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent`}
            >
              <PiKeyBold className="h-5 w-5" /> Login &amp; password
            </button>
          </div>
        </>
      )}
    </>
  );
}

/**
 * The agency's sign-in. The password it was given cannot be shown (it is stored only as a one-way hash),
 * so this sets a new one, shows it, and emails it to the agency.
 */
function LoginModal({ app, onClose, onDone }: { app: ApplicationListItem; onClose: () => void; onDone: () => void }) {
  const [password, setPassword] = useState(suggestPassword);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ password: string; emailSent: boolean } | null>(null);
  const tooShort = password.trim().length < PASSWORD_MIN;
  const login = app.login!;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await adminApi.setAgencyPassword(app.id, password.trim());
      setResult({ password: password.trim(), emailSent: res.emailSent });
      onDone();
    } catch (err) {
      setError(extractError(err));
    } finally {
      setBusy(false);
    }
  }

  const btn = 'inline-flex h-11 items-center rounded-full px-5 text-[15px] font-bold transition-colors disabled:opacity-50';
  return (
    <Modal title={`Login · ${app.legalName ?? 'Agency'}`} onClose={busy ? () => undefined : onClose}>
      <div className="space-y-4 text-base">
        <div className="rounded-xl bg-slate-50 px-4 py-3 dark:bg-slate-900">
          <div className="text-sm text-slate-500 dark:text-slate-400">Sign-in email</div>
          <div className="font-semibold text-slate-900 dark:text-white">{login.email}</div>
          <div className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Status: <span className={login.status === 'ACTIVE' ? 'font-semibold text-emerald-600' : 'font-semibold text-red-600'}>{login.status === 'ACTIVE' ? 'Can sign in' : 'Suspended'}</span>
          </div>
        </div>

        {result ? (
          <div className="space-y-3">
            <p className={result.emailSent ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
              {result.emailSent ? 'New password saved and emailed to the agency.' : 'New password saved, but the email could not be sent. Share it with the agency yourself.'}
            </p>
            <div className="rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-700">
              Password: <strong className="font-mono">{result.password}</strong>
            </div>
            <div className="flex justify-end">
              <button onClick={onClose} className={`${btn} bg-[var(--primary)] text-[var(--on-primary)] hover:bg-[var(--primary-hover)]`}>Done</button>
            </div>
          </div>
        ) : (
          <>
            <p className="text-slate-500 dark:text-slate-400">The current password can&apos;t be shown. Set a new one to share it; it is emailed to the agency.</p>
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">New password</span>
              <div className="flex gap-2">
                <input
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-base text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <button type="button" disabled={busy} onClick={() => setPassword(suggestPassword())} className={`${btn} border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800`}>New</button>
              </div>
            </label>
            {tooShort && <p className="text-sm text-red-600">The password needs at least {PASSWORD_MIN} characters.</p>}
            {error && <p className="text-sm text-red-600">{error}</p>}
            <div className="flex justify-end gap-2">
              <button disabled={busy} onClick={onClose} className={`${btn} border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800`}>Cancel</button>
              <button disabled={busy || tooShort} onClick={save} className={`${btn} bg-[var(--primary)] text-[var(--on-primary)] hover:bg-[var(--primary-hover)]`}>
                {busy ? 'Saving…' : 'Save and email'}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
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
