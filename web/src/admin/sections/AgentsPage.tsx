import { Icons } from '../../components/layout/icons';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from '../../lib/router';
import { AgenciesTab, PendingTab, RejectedTab } from '../AgencyManagementPage';
import { CreateAgencyForm } from '../CreateAgencyForm';
import { usePendingRegistrations } from '../../hooks/usePendingRegistrations';
import { AppShell } from '../../components/layout/AppShell';
import { Button, Field, Modal, PageHeader, Toggle } from '../../components/ui/kit';
import {
  PiCheckCircleFill,
  PiDotsThreeVerticalBold,
  PiEyeBold,
  PiKeyBold,
  PiPauseCircleBold,
  PiPlayCircleBold,
  PiSignOutBold,
  PiTrashBold,
  PiWarningBold,
} from 'react-icons/pi';
import { Pagination } from '../../components/ui/Pagination';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { passwordOk, suggestPassword } from '../../shared/password';
import { PasswordChecklist } from '../../shared/PasswordChecklist';
import { MENU_BUTTON, MENU_DANGER, MENU_GOOD, MENU_ITEM, MENU_NEUTRAL, MENU_PANEL, MENU_WARN, StatusBadge } from '../rowMenu';
import * as agentsApi from '../../api/agents.api';
import type { Agent, Permissions } from '../../api/agents.api';
import * as adminApi from '../../api/admin.api';
import { AlertMessage } from '../../components/ui/AlertMessage';
import { confirmDanger } from '../../lib/alerts';
import { PhoneInput } from '../../shared/PhoneInput';
import { StepModal } from '../StepModal';
import { INDIAN_STATES, normaliseField, formatProblem } from '../../onboarding/validation';

type AgentProfileKey = 'addressLine1' | 'addressLine2' | 'city' | 'state' | 'postalCode' | 'country' | 'website' | 'socialProfile' | 'pan' | 'referralSource' | 'preferredLanguage' | 'preferredChannel';

/** Address & profile and proofs & preferences of a new agent: the same sections as the agency registration form. */
/** The same outlined boxes as the Create agency form. */
const AGENT_INPUT =
  'h-11 w-full rounded-xl border border-[var(--field-border)] bg-[var(--card)] px-3.5 text-sm text-[var(--ink)] outline-none placeholder:text-[var(--muted)] focus:border-[var(--ink)]';

const AGENT_ADDRESS: { key: AgentProfileKey; label: string; placeholder?: string }[] = [
  { key: 'addressLine1', label: 'Address line 1', placeholder: 'Building, street' },
  { key: 'addressLine2', label: 'Address line 2', placeholder: 'Area, landmark' },
  { key: 'city', label: 'City', placeholder: 'e.g. Kochi' },
  { key: 'state', label: 'State' },
  { key: 'postalCode', label: 'Postal code', placeholder: '6-digit PIN code' },
  { key: 'country', label: 'Country', placeholder: 'India' },
  { key: 'website', label: 'Website', placeholder: 'www.example.com' },
  { key: 'socialProfile', label: 'Social media page', placeholder: 'Instagram or Facebook link' },
];
const AGENT_PROOFS: { key: AgentProfileKey; label: string; placeholder?: string }[] = [
  { key: 'pan', label: 'PAN', placeholder: 'AAAAA0000A' },
  { key: 'referralSource', label: 'How did they hear about Parakkat?', placeholder: 'e.g. our sales team, Instagram' },
  { key: 'preferredLanguage', label: 'Preferred language', placeholder: 'e.g. English, Malayalam, Hindi' },
  { key: 'preferredChannel', label: 'Best way to reach them' },
];

const PERM_LABELS: { key: keyof Permissions; label: string }[] = [
  { key: 'canBook', label: 'Book' },
  { key: 'canCancel', label: 'Cancel' },
  { key: 'canModify', label: 'Modify' },
  { key: 'canViewReports', label: 'Reports' },
];

type StatusFilter = 'all' | 'ACTIVE' | 'SUSPENDED';
type Credential = { email: string; password: string; emailSent: boolean; isNew: boolean };

type AgentTab = 'agents' | 'pending' | 'rejected';
const TAB_ON = 'bg-white dark:bg-slate-800 font-bold text-slate-800 dark:text-white shadow-xs';
const TAB_OFF = 'text-slate-550 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-300';

/**
 * Agents working under an agency (named logins with permissions). Not used for now: the resort onboards
 * independent agents only (see AgentsPage). Kept for when agencies get their own staff logins.
 */
export function AgencyStaffAgentsPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as AgentTab) || 'agents';
  const setTab = (t: AgentTab) => setParams(t === 'agents' ? {} : { tab: t });
  // Independent agents register like agencies; their registrations are checked here.
  const pendingCount = usePendingRegistrations(true);
  const qc = useQueryClient();
  const { data: agents = [], isLoading } = useQuery({ queryKey: ['agents', 'all'], queryFn: agentsApi.listAllAgents });
  const [q, setQ] = useState(params.get('search') ?? '');
  useEffect(() => {
    const s = params.get('search');
    if (s != null) setQ(s);
  }, [params]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [creating, setCreating] = useState(false);
  const [credential, setCredential] = useState<Credential | null>(null);
  const [loginFor, setLoginFor] = useState<Agent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  // Row menus are fixed on screen under their button, so a horizontally scrolling table never clips them.
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 20;

  const invalidate = () => qc.invalidateQueries({ queryKey: ['agents', 'all'] });
  const onErr = (e: unknown) => setError(extractError(e));

  const statusM = useMutation({ mutationFn: (v: { id: string; status: 'ACTIVE' | 'SUSPENDED' }) => agentsApi.setAgentStatus(v.id, v.status), onSuccess: invalidate, onError: onErr });
  const logoutM = useMutation({ mutationFn: (id: string) => agentsApi.forceLogoutAgent(id), onSuccess: invalidate, onError: onErr });
  const deleteM = useMutation({ mutationFn: (id: string) => agentsApi.deleteAgent(id), onSuccess: invalidate, onError: onErr });
  const busy = statusM.isPending || logoutM.isPending || deleteM.isPending;

  const rows = useMemo(() => {
    const text = q.trim().toLowerCase();
    return agents.filter(
      (a) =>
        (statusFilter === 'all' || a.status === statusFilter) &&
        (!text || [a.name ?? '', a.email, a.agencyName ?? '', a.phone ?? ''].some((f) => f.toLowerCase().includes(text))),
    );
  }, [agents, q, statusFilter]);
  const filtersActive = !!q || statusFilter !== 'all';
  const lastPage = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const shown = rows.slice((Math.min(page, lastPage) - 1) * PAGE_SIZE, Math.min(page, lastPage) * PAGE_SIZE);
  const filterCls =
    'rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 transition-all';

  const act = (fn: () => void) => () => { setActiveMenuId(null); fn(); };

  return (
    <AppShell>
      {activeMenuId && (
        <div
          className="fixed inset-0 z-40 cursor-default"
          onClick={() => setActiveMenuId(null)}
          onWheel={() => setActiveMenuId(null)}
          onTouchMove={() => setActiveMenuId(null)}
        />
      )}
      <PageHeader
        title="Agent Management"
        subtitle="Agents, their sign-in and permissions, and independent agent registrations."
      />

      <AlertMessage message={error} onClose={() => setError(null)} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex max-w-full overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden rounded-xl border border-slate-200/40 bg-slate-100 p-0.5 text-sm dark:border-slate-800/40 dark:bg-slate-900/60">
        <button onClick={() => setTab('agents')} className={`shrink-0 rounded-lg px-4 py-2 transition-all ${tab === 'agents' ? TAB_ON : TAB_OFF}`}>
          Agents
        </button>
        <button onClick={() => setTab('pending')} className={`shrink-0 rounded-lg px-4 py-2 transition-all ${tab === 'pending' ? TAB_ON : TAB_OFF}`}>
          Pending Registrations
          {pendingCount > 0 && (
            <span className="ml-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#d93036] px-1.5 text-[11px] font-bold tabular-nums text-white">{pendingCount}</span>
          )}
        </button>
        <button onClick={() => setTab('rejected')} className={`shrink-0 rounded-lg px-4 py-2 transition-all ${tab === 'rejected' ? TAB_ON : TAB_OFF}`}>
          Rejected
        </button>
      </div>
        <button onClick={() => { setError(null); setCreating(true); }} className="flex h-11 items-center gap-1.5 rounded-full bg-[var(--primary)] px-5 text-sm font-bold text-[var(--on-primary)] transition-all hover:bg-[var(--primary-hover)] active:scale-95">
          <Icons.agents className="h-4 w-4" /> Create Agent
        </button>
      </div>

      {tab === 'pending' && <PendingTab independent onError={setError} />}
      {tab === 'rejected' && <RejectedTab independent />}
      {tab === 'agents' && (<>

      {creating && (
        <CreateAgentSection
          onClose={() => setCreating(false)}
          onCreated={(c) => { setCreating(false); if (c) setCredential({ ...c, isNew: true }); }}
        />
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-80 lg:w-96">
          <input
            value={q}
            onChange={(e) => { setQ(e.target.value); setPage(1); }}
            placeholder="Search name, email, phone, agency…"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none transition-all"
          />
        </div>
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value as StatusFilter); setPage(1); }} className={filterCls}>
          <option value="all">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="SUSPENDED">Disabled</option>
        </select>
        {filtersActive && (
          <button
            onClick={() => { setQ(''); setStatusFilter('all'); setPage(1); }}
            className="rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2 text-sm text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors"
          >
            Clear
          </button>
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200/50 bg-white dark:border-slate-800/40 dark:bg-slate-900/30 shadow-xs">
        <table className="agency-table w-full text-base">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs uppercase tracking-wider text-slate-405 dark:text-slate-500">
              <th className="px-4 py-3">Agent</th>
              <th className="px-4 py-3">Agency</th>
              <th className="px-4 py-3">Contact</th>
              <th className="px-4 py-3">Permissions</th>
              <th className="px-4 py-3 text-right">Bookings</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/40">
            {isLoading && <SkeletonRows rows={6} cols={7} />}
            {shown.map((a) => (
              <tr key={a.id} className="border-b border-slate-100 dark:border-slate-800/20 hover:bg-slate-50/50 dark:hover:bg-slate-900/10 transition-colors">
                <td className="px-4 py-3">
                  <Link to={`/admin/agents/${a.id}`} className="font-bold text-blue-600 hover:underline dark:text-blue-400">
                    {a.name || a.email}
                  </Link>
                  {a.designation && <div className="text-sm text-slate-500 dark:text-slate-400">{a.designation}</div>}
                </td>
                <td className="px-4 py-3 font-semibold text-slate-800 dark:text-slate-200">{a.agencyName ?? '—'}</td>
                <td className="px-4 py-3">
                  {a.phone && <div className="text-slate-800 dark:text-slate-200">{a.phone}</div>}
                  <div className="text-sm text-slate-700 dark:text-slate-300">{a.email}</div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1">
                    {PERM_LABELS.filter((p) => a[p.key]).map((p) => (
                      <span key={p.key} className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">{p.label}</span>
                    ))}
                    {PERM_LABELS.every((p) => !a[p.key]) && <span className="text-sm text-slate-400">None</span>}
                  </div>
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-slate-800 dark:text-slate-200">{a.bookings}</td>
                <td className="px-4 py-3"><StatusBadge status={a.status} offLabel="Disabled" /></td>
                <td className="px-4 py-3">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const rect = e.currentTarget.getBoundingClientRect();
                        setMenuPos({ top: rect.bottom + 6, right: window.innerWidth - rect.right });
                        setActiveMenuId(activeMenuId === a.id ? null : a.id);
                      }}
                      aria-label="Agent actions"
                      aria-expanded={activeMenuId === a.id}
                      className={MENU_BUTTON}
                    >
                      <PiDotsThreeVerticalBold className="h-5 w-5" />
                    </button>
                    {activeMenuId === a.id && (
                      <div role="menu" style={menuPos ?? undefined} className={MENU_PANEL}>
                        <Link to={`/admin/agents/${a.id}`} role="menuitem" className={`${MENU_ITEM} ${MENU_NEUTRAL}`}>
                          <PiEyeBold className="h-5 w-5" /> View details
                        </Link>
                        <button type="button" role="menuitem" onClick={act(() => setLoginFor(a))} className={`${MENU_ITEM} ${MENU_NEUTRAL}`}>
                          <PiKeyBold className="h-5 w-5" /> Login &amp; password
                        </button>
                        <button type="button" role="menuitem" disabled={busy} onClick={act(() => logoutM.mutate(a.id))} className={`${MENU_ITEM} ${MENU_NEUTRAL}`}>
                          <PiSignOutBold className="h-5 w-5" /> Force logout
                        </button>
                        {a.status === 'ACTIVE' ? (
                          <button type="button" role="menuitem" disabled={busy} onClick={act(() => statusM.mutate({ id: a.id, status: 'SUSPENDED' }))} className={`${MENU_ITEM} ${MENU_WARN}`}>
                            <PiPauseCircleBold className="h-5 w-5" /> Disable
                          </button>
                        ) : (
                          <button type="button" role="menuitem" disabled={busy} onClick={act(() => statusM.mutate({ id: a.id, status: 'ACTIVE' }))} className={`${MENU_ITEM} ${MENU_GOOD}`}>
                            <PiPlayCircleBold className="h-5 w-5" /> Activate
                          </button>
                        )}
                        <button
                          type="button"
                          role="menuitem"
                          disabled={busy}
                          onClick={act(() => void confirmDanger('Delete this agent?', a.email, 'Delete').then((ok) => { if (ok) deleteM.mutate(a.id); }))}
                          className={`${MENU_ITEM} ${MENU_DANGER}`}
                        >
                          <PiTrashBold className="h-5 w-5" /> Delete
                        </button>
                      </div>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {!isLoading && rows.length === 0 && (
              <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-400 dark:text-slate-500">No agents found.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {rows.length > PAGE_SIZE && <Pagination page={Math.min(page, lastPage)} pageSize={PAGE_SIZE} total={rows.length} onPage={setPage} />}
      </>)}


      {loginFor && (
        <AgentLoginModal
          agent={loginFor}
          onClose={() => setLoginFor(null)}
          onSaved={(c) => { invalidate(); setLoginFor(null); setCredential({ ...c, isNew: false }); }}
        />
      )}

      {credential && (
        <Modal title={credential.isNew ? 'Agent created' : 'Password changed'} onClose={() => setCredential(null)} footer={<Button variant="primary" onClick={() => setCredential(null)}>Done</Button>}>
          <div className="flex items-start gap-3">
            {credential.emailSent ? (
              <PiCheckCircleFill className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
            ) : (
              <PiWarningBold className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" />
            )}
            <p className="text-base">
              {credential.emailSent ? (
                <>The sign-in details have been emailed to <strong>{credential.email}</strong>.</>
              ) : (
                <>The login is ready, but <strong>the email could not be sent</strong>. Share these details with the agent yourself.</>
              )}
            </p>
          </div>
          <div className="mt-3 space-y-1 rounded-xl bg-[var(--inner)] px-4 py-3 text-base">
            <div>Email: <strong>{credential.email}</strong></div>
            <div>Password: <strong className="font-mono">{credential.password}</strong></div>
          </div>
        </Modal>
      )}
    </AppShell>
  );
}

/** Same as an agency's Login & password: the old password can't be shown (stored hashed), so a new one is set, shown and emailed. */
function AgentLoginModal({ agent, onClose, onSaved }: { agent: Agent; onClose: () => void; onSaved: (c: { email: string; password: string; emailSent: boolean }) => void }) {
  const [password, setPassword] = useState(suggestPassword);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tooShort = !passwordOk(password.trim());

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await agentsApi.resetAgentPassword(agent.id, password.trim());
      onSaved({ email: agent.email, password: password.trim(), emailSent: !!res.emailSent });
    } catch (err) {
      setError(extractError(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`Login · ${agent.name || agent.email}`}
      onClose={busy ? () => undefined : onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" onClick={save} disabled={busy || tooShort}>{busy ? 'Saving…' : 'Save and email'}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-xl bg-[var(--inner)] px-4 py-3">
          <div className="text-sm text-[var(--muted)]">Sign-in email</div>
          <div className="text-base font-semibold text-[var(--ink)]">{agent.email}</div>
          <div className="mt-1 text-sm text-[var(--muted)]">
            Status: <span className={agent.status === 'ACTIVE' ? 'font-semibold text-emerald-600' : 'font-semibold text-red-600'}>{agent.status === 'ACTIVE' ? 'Can sign in' : 'Disabled'}</span>
          </div>
        </div>
        <p className="text-base text-[var(--muted)]">The current password can&apos;t be shown. Set a new one; it is emailed to the agent and signs them out everywhere.</p>
        <Field label="New password">
          <div className="flex gap-2">
            <input value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" spellCheck={false} className={`${AGENT_INPUT} font-mono text-base`} />
            <Button type="button" onClick={() => setPassword(suggestPassword())} disabled={busy}>New</Button>
          </div>
        </Field>
        <PasswordChecklist password={password.trim()} className="mt-2" />
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </Modal>
  );
}

/** Searchable agency typeahead — filters by legal name or GSTIN as you type. */
function AgencyPicker({
  agencies,
  value,
  onChange,
}: {
  agencies: { id: string; legalName: string; gstin: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const selected = agencies.find((a) => a.id === value);
  const filtered = agencies
    .filter((a) => [a.legalName, a.gstin].some((f) => f.toLowerCase().includes(query.toLowerCase())))
    .slice(0, 8);

  return (
    <div className="relative">
      <input
        value={open ? query : selected?.legalName ?? ''}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); if (value) onChange(''); }}
        // Opens on a click or typing, not on focus: the pop-up focuses this box first, so it would open by itself.
        onClick={() => { if (!open) { setOpen(true); setQuery(''); } }}
        onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="Search agency by name or GSTIN…"
        className={AGENT_INPUT}
      />
      {open && (
        <div className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-lg border border-slate-200 bg-white">
          {filtered.length === 0 ? (
            <div className="px-3 py-2 text-sm text-slate-400">No active agencies found.</div>
          ) : (
            filtered.map((a) => (
              <button
                key={a.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { onChange(a.id); setOpen(false); setQuery(''); }}
                className={`flex w-full flex-col items-start px-3 py-2 text-left hover:bg-slate-50 ${a.id === value ? 'bg-blue-50' : ''}`}
              >
                <span className="text-sm font-medium text-slate-800">{a.legalName}</span>
                <span className="font-mono text-xs text-slate-400">{a.gstin}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function CreateAgentSection({ onClose, onCreated }: { onClose: () => void; onCreated: (c: { email: string; password: string; emailSent: boolean } | null) => void }) {
  const qc = useQueryClient();
  const { data: agencies } = useQuery({ queryKey: ['agencies', 'every'], queryFn: adminApi.listEveryAgency });
  const [form, setForm] = useState({ name: '', email: '', agencyId: '', designation: '', phone: '', whatsapp: '' });
  const [whatsappSame, setWhatsappSame] = useState(false);
  const [profile, setProfile] = useState<Partial<Record<AgentProfileKey, string>>>({ country: 'India' });
  const indian = !profile.country?.trim() || profile.country.trim().toLowerCase() === 'india';
  const profileFields = { pan: profile.pan, postalCode: profile.postalCode, country: profile.country ?? '' };
  const panProblem = profile.pan ? formatProblem('pan', profileFields) : null;
  const postalProblem = profile.postalCode ? formatProblem('postalCode', profileFields) : null;
  // Only the filled-in parts are saved, tidied the same way as on the registration form.
  const profileToSave = Object.fromEntries(
    Object.entries(profile)
      .map(([k, v]) => [k, k === 'pan' || k === 'postalCode' ? normaliseField(k, profileFields) : (v ?? '').trim()])
      .filter(([, v]) => v),
  );
  // Phones in the form the server stores (no +91 for India), and what is wrong with them.
  const phone = normaliseField('repMobile', { repMobile: form.phone });
  const whatsapp = normaliseField('whatsappNumber', { whatsappNumber: form.whatsapp });
  const phoneProblem = form.phone ? formatProblem('repMobile', { repMobile: form.phone }) : null;
  const whatsappProblem = form.whatsapp ? formatProblem('whatsappNumber', { whatsappNumber: form.whatsapp }) : null;
  const [perms, setPerms] = useState<Permissions>({ canBook: true, canCancel: false, canModify: false, canViewReports: false });
  const [error, setError] = useState<string | null>(null);

  const activeAgencies = (agencies ?? []).filter((a) => a.status === 'ACTIVE');

  const create = useMutation({
    mutationFn: () => agentsApi.createAgent({
      name: form.name.trim(),
      email: form.email.trim(),
      agencyId: form.agencyId,
      permissions: perms,
      phone: phone || undefined,
      whatsappNumber: whatsapp || undefined,
      designation: form.designation.trim() || undefined,
      profile: Object.keys(profileToSave).length > 0 ? profileToSave : undefined,
    }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['agents', 'all'] }); onCreated(r.tempPassword ? { email: r.agent.email, password: r.tempPassword, emailSent: !!r.emailSent } : null); },
    onError: (e) => setError(extractError(e)),
  });

  const [step, setStep] = useState(0);
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim());

  /** Checks this step, then moves on; the last step saves. */
  function next() {
    setError(null);
    const wrong =
      step === 0
        ? [
            !form.agencyId && 'Agency',
            !form.name.trim() && 'Full name',
            (!phone || phoneProblem) && 'Mobile',
            whatsappProblem && 'WhatsApp',
            !emailOk && 'Email',
          ]
        : step === 1
          ? [postalProblem && 'Postal code']
          : [panProblem && 'PAN'];
    const names = wrong.filter(Boolean);
    if (names.length > 0) {
      setError(`Check ${names.length === 1 ? 'this field' : 'these fields'}: ${names.join(', ')}`);
      return;
    }
    if (step < 2) setStep(step + 1);
    else create.mutate();
  }

  const profileGrid = (list: typeof AGENT_ADDRESS) => (
    <div className="grid gap-3 sm:grid-cols-2">
        {list.map((f) => {
          const value = profile[f.key] ?? '';
          const set = (v: string) => setProfile((p) => ({ ...p, [f.key]: v }));
          const problem = f.key === 'pan' ? panProblem : f.key === 'postalCode' ? postalProblem : null;
          return (
            <Field key={f.key} label={f.label}>
              {f.key === 'state' && indian ? (
                <select value={value} onChange={(e) => set(e.target.value)} className={AGENT_INPUT}>
                  <option value="">Select a state</option>
                  {INDIAN_STATES.map((st) => <option key={st} value={st}>{st}</option>)}
                </select>
              ) : f.key === 'preferredChannel' ? (
                <select value={value} onChange={(e) => set(e.target.value)} className={AGENT_INPUT}>
                  <option value="">Select</option>
                  <option value="WHATSAPP">WhatsApp</option>
                  <option value="PHONE">Phone call</option>
                  <option value="EMAIL">Email</option>
                </select>
              ) : (
                <input className={AGENT_INPUT}
                  value={value}
                  placeholder={f.placeholder}
                  inputMode={f.key === 'postalCode' && indian ? 'numeric' : undefined}
                  onChange={(e) => set(f.key === 'pan' ? e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10) : f.key === 'postalCode' && indian ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value)}
                />
              )}
              {problem && <span className="mt-1 block text-xs text-red-600">{problem}</span>}
            </Field>
          );
        })}
    </div>
  );

  return (
    <StepModal
      title="Create agent"
      steps={['Agency & contact', 'Address & profile', 'Proofs & permissions']}
      step={step}
      onClose={onClose}
      onBack={() => { setError(null); setStep(step - 1); }}
      onNext={next}
      busy={create.isPending}
      error={error}
      onClearError={() => setError(null)}
      submitLabel="Create agent"
    >
      {step === 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Agency *">
              <AgencyPicker agencies={activeAgencies} value={form.agencyId} onChange={(id) => setForm({ ...form, agencyId: id })} />
            </Field>
          </div>
          <Field label="Full name *"><input className={AGENT_INPUT} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Agent name" /></Field>
          <Field label="Designation (optional)"><input className={AGENT_INPUT} value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} placeholder="e.g. Sales executive" /></Field>
          <div>
            <label htmlFor="new-agent-phone" className="mb-1.5 block text-sm text-[var(--ink)]">Mobile *</label>
            <PhoneInput
              id="new-agent-phone"
              aria-invalid={!!phoneProblem}
              className={AGENT_INPUT}
              value={form.phone}
              onChange={(v) => setForm((f) => ({ ...f, phone: v, whatsapp: whatsappSame ? v : f.whatsapp }))}
              onBlur={() => undefined}
            />
            {phoneProblem && <p className="mt-1 text-xs text-red-600">{phoneProblem}</p>}
          </div>
          <div>
            <label htmlFor="new-agent-whatsapp" className="mb-1.5 block text-sm text-[var(--ink)]">WhatsApp (optional)</label>
            <div className={whatsappSame ? 'pointer-events-none opacity-60' : ''}>
              <PhoneInput
                id="new-agent-whatsapp"
                aria-invalid={!!whatsappProblem}
                className={AGENT_INPUT}
                value={form.whatsapp}
                onChange={(v) => setForm((f) => ({ ...f, whatsapp: v }))}
                onBlur={() => undefined}
              />
            </div>
            <label className="mt-1.5 inline-flex cursor-pointer items-center gap-2 text-sm text-[var(--muted)]">
              <input
                type="checkbox"
                checked={whatsappSame}
                onChange={(e) => { setWhatsappSame(e.target.checked); setForm((f) => ({ ...f, whatsapp: e.target.checked ? f.phone : '' })); }}
                className="h-4 w-4"
              />
              Same as mobile number
            </label>
            {whatsappProblem && <p className="mt-1 text-xs text-red-600">{whatsappProblem}</p>}
          </div>
          <div className="sm:col-span-2">
            <Field label="Email (used to sign in) *"><input className={AGENT_INPUT} type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="agent@agency.com" /></Field>
          </div>
        </div>
      )}
      {step === 1 && (
        <section>
          <h3 className="mb-3 text-sm font-bold text-[var(--ink)]">Address & profile <span className="font-normal text-[var(--muted)]">(optional)</span></h3>
          {profileGrid(AGENT_ADDRESS)}
        </section>
      )}
      {step === 2 && (
        <div className="space-y-5">
          <section>
            <h3 className="mb-3 text-sm font-bold text-[var(--ink)]">Proofs & preferences <span className="font-normal text-[var(--muted)]">(optional)</span></h3>
            {profileGrid(AGENT_PROOFS)}
          </section>
          <section>
            <h3 className="mb-2 text-sm font-bold text-[var(--ink)]">Permissions</h3>
            <div className="space-y-2 rounded-xl bg-[var(--inner)] p-3">
              {PERM_LABELS.map((p) => (
                <div key={p.key} className="flex items-center justify-between">
                  <span className="text-sm text-[var(--ink)]">{p.label}</span>
                  <Toggle checked={perms[p.key]} onChange={(v) => setPerms((prev) => ({ ...prev, [p.key]: v }))} />
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </StepModal>
  );
}

function extractError(err: unknown): string {
  return (err as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'Something went wrong';
}

/**
 * Agent Management: independent agents (freelancers, one login each). They go through the same onboarding
 * as an agency: registration or staff entry, sales verification, admin approval, then active.
 */
export function AgentsPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as AgentTab) || 'agents';
  const setTab = (t: AgentTab) => setParams(t === 'agents' ? {} : { tab: t });
  const pendingCount = usePendingRegistrations(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <AppShell>
      <PageHeader
        title="Agent Management"
        subtitle="Independent agents: registrations, approval and their accounts."
      />
      <AlertMessage message={error} onClose={() => setError(null)} />
      {creating && <CreateAgencyForm independent onClose={() => setCreating(false)} />}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex max-w-full overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden rounded-xl border border-slate-200/40 bg-slate-100 p-0.5 text-sm dark:border-slate-800/40 dark:bg-slate-900/60">
        <button onClick={() => setTab('agents')} className={`shrink-0 rounded-lg px-4 py-2 transition-all ${tab === 'agents' ? TAB_ON : TAB_OFF}`}>
          Agents
        </button>
        <button onClick={() => setTab('pending')} className={`shrink-0 rounded-lg px-4 py-2 transition-all ${tab === 'pending' ? TAB_ON : TAB_OFF}`}>
          Pending Registrations
          {pendingCount > 0 && (
            <span className="ml-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#d93036] px-1.5 text-[11px] font-bold tabular-nums text-white">{pendingCount}</span>
          )}
        </button>
        <button onClick={() => setTab('rejected')} className={`shrink-0 rounded-lg px-4 py-2 transition-all ${tab === 'rejected' ? TAB_ON : TAB_OFF}`}>
          Rejected
        </button>
      </div>
        <button onClick={() => { setError(null); setCreating(true); }} className="flex h-11 items-center gap-1.5 rounded-full bg-[var(--primary)] px-5 text-sm font-bold text-[var(--on-primary)] transition-all hover:bg-[var(--primary-hover)] active:scale-95">
          <Icons.agents className="h-4 w-4" /> Create Agent
        </button>
      </div>

      {tab === 'agents' && <AgenciesTab independent onError={setError} />}
      {tab === 'pending' && <PendingTab independent onError={setError} />}
      {tab === 'rejected' && <RejectedTab independent />}
    </AppShell>
  );
}
