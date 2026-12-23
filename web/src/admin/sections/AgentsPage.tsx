import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '../../lib/router';
import { AppShell } from '../../components/layout/AppShell';
import { Badge, Button, DataTable, Field, Modal, PageHeader, SearchInput, Stat, Toggle, Toolbar, type Column } from '../../components/ui/kit';
import { Icons } from '../../components/layout/icons';
import { CountUp } from '../../components/ui/CountUp';
import * as agentsApi from '../../api/agents.api';
import type { Agent, Permissions } from '../../api/agents.api';
import * as adminApi from '../../api/admin.api';
import { AgentCreditLimitsModal } from '../../shared/AgentCreditLimitsModal';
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

export function AgentsPage() {
  const qc = useQueryClient();
  const { data: agents = [], isLoading } = useQuery({ queryKey: ['agents', 'all'], queryFn: agentsApi.listAllAgents });
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const [credential, setCredential] = useState<{ email: string; password: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [creditFor, setCreditFor] = useState<Agent | null>(null);
  // Row menus are fixed on screen under their button, so a horizontally scrolling table never clips them.
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null);

  const invalidate = () => qc.invalidateQueries({ queryKey: ['agents', 'all'] });
  const onErr = (e: unknown) => setError(extractError(e));

  const statusM = useMutation({ mutationFn: (v: { id: string; status: 'ACTIVE' | 'SUSPENDED' }) => agentsApi.setAgentStatus(v.id, v.status), onSuccess: invalidate, onError: onErr });
  const resetM = useMutation({ mutationFn: (a: Agent) => agentsApi.resetAgentPassword(a.id).then((r) => ({ email: a.email, password: r.tempPassword })), onSuccess: (c) => { invalidate(); setCredential(c); }, onError: onErr });
  const logoutM = useMutation({ mutationFn: (id: string) => agentsApi.forceLogoutAgent(id), onSuccess: invalidate, onError: onErr });
  const deleteM = useMutation({ mutationFn: (id: string) => agentsApi.deleteAgent(id), onSuccess: invalidate, onError: onErr });
  const busy = statusM.isPending || resetM.isPending || logoutM.isPending || deleteM.isPending;

  const rows = useMemo(
    () => agents.filter((a) => [a.name ?? '', a.email, a.agencyName ?? ''].some((f) => f.toLowerCase().includes(q.toLowerCase()))),
    [agents, q],
  );

  const columns: Column<Agent>[] = [
    {
      header: 'Agent',
      render: (a) => (
        <Link to={`/admin/agents/${a.id}`} className="block hover:underline">
          {/* Agents without a name show their email as the main line instead of a dash. */}
          <div className="font-medium text-slate-800">{a.name || a.email}</div>
          {a.name && <div className="text-xs text-slate-400">{a.email}</div>}
        </Link>
      ),
    },
    { header: 'Agency', render: (a) => a.agencyName },
    {
      header: 'Permissions',
      render: (a) => (
        <div className="flex flex-wrap gap-1">
          {PERM_LABELS.filter((p) => a[p.key]).map((p) => (
            <span key={p.key} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">{p.label}</span>
          ))}
          {PERM_LABELS.every((p) => !a[p.key]) && <span className="text-xs text-slate-400">None</span>}
        </div>
      ),
    },
    { header: 'Bookings', align: 'right', render: (a) => a.bookings },
    { header: 'Status', render: (a) => <Badge tone={a.status === 'ACTIVE' ? 'green' : 'slate'}>{a.status === 'ACTIVE' ? 'Active' : 'Disabled'}</Badge> },
    {
      header: 'Actions',
      align: 'right',
      render: (a) => (
        <div className="relative flex justify-end">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
                      const rect = e.currentTarget.getBoundingClientRect();
                      setMenuPos({ top: rect.bottom + 4, right: window.innerWidth - rect.right });
              setActiveMenuId(activeMenuId === a.id ? null : a.id);
            }}
            aria-label="Agent actions"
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
                  setCreditFor(a);
                }}
                className="text-[var(--ink)]"
              >
                Credit limits
              </button>
              {a.status === 'ACTIVE' ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setActiveMenuId(null);
                    statusM.mutate({ id: a.id, status: 'SUSPENDED' });
                  }}
                  className="w-full text-left px-2.5 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-lg transition-colors"
                >
                  Disable
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setActiveMenuId(null);
                    statusM.mutate({ id: a.id, status: 'ACTIVE' });
                  }}
                  className="w-full text-left px-2.5 py-1.5 text-xs font-semibold text-green-600 dark:text-green-400 hover:bg-green-50 dark:hover:bg-green-950/20 rounded-lg transition-colors"
                >
                  Activate
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setActiveMenuId(null);
                  resetM.mutate(a);
                }}
                className="w-full text-left px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900 rounded-lg transition-colors"
              >
                Reset pwd
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setActiveMenuId(null);
                  logoutM.mutate(a.id);
                }}
                className="w-full text-left px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900 rounded-lg transition-colors"
              >
                Force logout
              </button>
              <div className="border-t border-slate-100 dark:border-slate-900 my-1" />
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setActiveMenuId(null);
                  void confirmDanger('Delete this agent?', a.email, 'Delete').then((ok) => { if (ok) deleteM.mutate(a.id); });
                }}
                className="w-full text-left px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-lg transition-colors"
              >
                Delete
              </button>
            </div>
          )}
        </div>
      ),
    },
  ];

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
        subtitle="All agents across every agency — create, disable, reset credentials and force logout."
        actions={!creating && <Button variant="primary" onClick={() => { setError(null); setCreating(true); }}>+ Create Agent</Button>}
      />

      <AlertMessage message={error} onClose={() => setError(null)} />

      {creating && (
        <CreateAgentSection
          onClose={() => setCreating(false)}
          onCreated={(c) => { setCreating(false); if (c) setCredential(c); }}
        />
      )}

      <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Total Agents" value={<CountUp to={agents.length} />} tone="blue" />
        <Stat label="Active" value={<CountUp to={agents.filter((a) => a.status === 'ACTIVE').length} />} tone="green" />
        <Stat label="Disabled" value={<CountUp to={agents.filter((a) => a.status === 'SUSPENDED').length} />} tone="slate" />
        <Stat label="Bookings (all)" value={<CountUp to={agents.reduce((s, a) => s + a.bookings, 0)} />} tone="violet" />
      </div>

      <Toolbar><SearchInput value={q} onChange={setQ} placeholder="Search agents or agency…" /></Toolbar>

      <DataTable columns={columns} rows={rows} rowKey={(a) => a.id} empty="No agents found." loading={isLoading} resetPageOn={q} />

      {creditFor && (
        <AgentCreditLimitsModal agentId={creditFor.id} agentLabel={creditFor.name || creditFor.email} onClose={() => setCreditFor(null)} />
      )}

      {credential && (
        <Modal title="Temporary password" onClose={() => setCredential(null)} footer={<Button variant="primary" onClick={() => setCredential(null)}>Done</Button>}>
          <p className="text-sm text-slate-600">Share these credentials with the agent. The password is shown only once.</p>
          <div className="mt-3 space-y-1 rounded-lg border border-slate-100 bg-slate-50 p-3 text-sm">
            <div><span className="text-slate-400">Email:</span> <span className="font-medium text-slate-800">{credential.email}</span></div>
            <div><span className="text-slate-400">Password:</span> <span className="font-mono font-medium text-slate-800">{credential.password}</span></div>
          </div>
        </Modal>
      )}
    </AppShell>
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
        onFocus={() => { setOpen(true); setQuery(''); }}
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

function CreateAgentSection({ onClose, onCreated }: { onClose: () => void; onCreated: (c: { email: string; password: string } | null) => void }) {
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
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['agents', 'all'] }); onCreated(r.tempPassword ? { email: r.agent.email, password: r.tempPassword } : null); },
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
