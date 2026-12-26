import { useEffect, useState } from 'react';
import { useSearchParams } from '../../lib/router';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PiBriefcaseBold, PiChartLineUpBold, PiCopyBold, PiEyeBold, PiPulseBold, PiEyeSlashBold, PiShieldCheckBold, PiTrashBold, PiUserPlusBold, PiUsersThreeBold } from 'react-icons/pi';
import { HiPencil } from 'react-icons/hi2';
import { AppShell } from '../../components/layout/AppShell';
import { Badge, Button, DataTable, Modal, PageHeader, SearchInput, Select, Toggle, Toolbar, type Column, type Tone } from '../../components/ui/kit';
import { useAuth } from '../../hooks/useAuth';
import { confirmDanger, confirmDeactivate, showDeactivated, showAlert, showToast } from '../../lib/alerts';
import { useDebounced, usePage } from '../../hooks/usePage';
import * as usersApi from '../../api/users.api';
import * as couponsApi from '../../api/coupons.api';
import type { NewUser, PortalUser, UserRole } from '../../api/users.api';
import { ChoiceBox } from '../../shared/StaySearch';
import { passwordProblem } from '../../shared/password';
import { PasswordChecklist } from '../../shared/PasswordChecklist';
import { Link } from '../../lib/router';

const ROLES: { value: UserRole; label: string; hint: string }[] = [
  { value: 'ADMIN', label: 'Admin', hint: 'Full access to the whole portal, with users and settings.' },
  { value: 'SALES_MANAGER', label: 'Sales Manager', hint: 'Sees and changes bookings, agencies, rooms and prices. Cannot manage users or settings.' },
  { value: 'SALES_EXECUTIVE', label: 'Sales Executive', hint: 'Full access to the whole portal, settings included, except User Management.' },
  { value: 'VERIFIER', label: 'Verifier', hint: 'Checks agency registrations and documents.' },
  { value: 'AGENCY', label: 'Agency', hint: 'Runs one agency: its agents, bookings and payments.' },
  { value: 'AGENT', label: 'Agent', hint: 'Books rooms for one agency.' },
];
const roleLabel = (role: UserRole) => ROLES.find((r) => r.value === role)?.label ?? role;
const ROLE_TONE: Record<UserRole, Tone> = { ADMIN: 'violet', SALES_MANAGER: 'blue', SALES_EXECUTIVE: 'amber', VERIFIER: 'slate', AGENCY: 'green', AGENT: 'sky' };
/** Roles added here. Agencies and agents join through agency onboarding instead. */
const ADD_ROLES = ROLES.filter((r) => r.value === 'ADMIN' || r.value === 'SALES_MANAGER' || r.value === 'SALES_EXECUTIVE');
/** Stat cards: staff only. Verifier is left out, it is rarely used; agencies and agents live in Agency and Agent Management. */
const STAT_ROLES = ROLES.filter((r) => r.value !== 'VERIFIER' && r.value !== 'AGENCY' && r.value !== 'AGENT');
/** Roles listed on this page. */
const LIST_ROLES = ROLES.filter((r) => r.value !== 'AGENCY' && r.value !== 'AGENT');

const errorText = (err: unknown) => (err as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'Something went wrong.';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Every login of the portal, with a way to add one. */
export function UsersPage() {
  const [params] = useSearchParams();
  const [search, setSearch] = useState(params.get('search') ?? '');
  useEffect(() => {
    const s = params.get('search');
    if (s != null) setSearch(s);
  }, [params]);
  const [role, setRole] = useState<'all' | UserRole>('all');
  const [status, setStatus] = useState<'all' | 'ACTIVE' | 'SUSPENDED'>('all');
  const [adding, setAdding] = useState(false);
  const [created, setCreated] = useState<{ user: PortalUser; tempPassword?: string } | null>(null);
  const [editing, setEditing] = useState<PortalUser | null>(null);
  const { user: me } = useAuth();
  const qc = useQueryClient();
  const refresh = () => void qc.invalidateQueries({ queryKey: ['users'] });
  const statusChange = useMutation({
    mutationFn: ({ u, active }: { u: PortalUser; active: boolean }) => usersApi.setUserStatus(u.id, active ? 'ACTIVE' : 'SUSPENDED'),
    onSuccess: (u) => {
      refresh();
      if (u.status === 'ACTIVE') void showToast('success', 'Marked active');
      else void showDeactivated('Marked inactive', `${u.name || u.email} has been signed out and cannot sign in until marked active again.`);
    },
    onError: (err) => void showAlert('error', errorText(err)),
  });
  const removal = useMutation({
    mutationFn: (u: PortalUser) => usersApi.deleteUser(u.id),
    onSuccess: () => {
      refresh();
      void showToast('success', 'User deleted');
    },
    onError: (err) => void showAlert('error', errorText(err)),
  });
  const changeStatus = async (u: PortalUser, active: boolean) => {
    const who = u.name || u.email;
    if (!active && !(await confirmDeactivate('Mark inactive?', `${who} will be signed out and cannot sign in until marked active again.`, 'Mark inactive'))) return;
    statusChange.mutate({ u, active });
  };
  const remove = async (u: PortalUser) => {
    const who = u.name || u.email;
    if (await confirmDanger('Delete user?', `${who} will be removed and cannot sign in again. This cannot be undone.`, 'Delete')) removal.mutate(u);
  };

  const settledSearch = useDebounced(search.trim());
  const [page, setPage] = usePage(`${role} ${status} ${settledSearch}`);
  const query: usersApi.UserListQuery = {
    page,
    search: settledSearch || undefined,
    role: role === 'all' ? undefined : role,
    status: status === 'all' ? undefined : status,
  };
  const { data, isLoading, isError, isPlaceholderData, refetch } = useQuery({
    queryKey: ['users', query],
    queryFn: () => usersApi.listUsers(query),
    placeholderData: keepPreviousData,
  });

  const columns: Column<PortalUser>[] = [
    {
      header: 'User',
      render: (u) => (
        <div>
          <div className="font-bold text-[var(--ink)]">{u.name || u.email}</div>
          {u.name && <div className="text-xs text-[var(--muted)]">{u.email}</div>}
        </div>
      ),
    },
    { header: 'Role', render: (u) => <Badge tone={ROLE_TONE[u.role]}>{roleLabel(u.role)}</Badge> },
    { header: 'Status', render: (u) => <Badge tone={u.status === 'ACTIVE' ? 'green' : 'red'}>{u.status === 'ACTIVE' ? 'Active' : 'Inactive'}</Badge> },
    { header: '2-step login', render: (u) => (u.mfaEnabled ? 'On' : <span className="text-[var(--muted)]">Off</span>) },
    { header: 'Added on', render: (u) => new Date(u.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) },
    {
      header: 'Actions',
      render: (u) =>
        u.id === me?.id ? (
          <div className="flex items-center gap-3">
            <span className="text-sm text-[var(--muted)]">You</span>
            <ActivityLink user={u} />
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <ActivityLink user={u} />
            <label className="mr-1 flex items-center gap-2 text-sm text-[var(--muted)]" title={u.status === 'ACTIVE' ? 'Mark inactive' : 'Mark active'}>
              <Toggle checked={u.status === 'ACTIVE'} label={`${u.status === 'ACTIVE' ? 'Mark inactive' : 'Mark active'}: ${u.name || u.email}`} disabled={statusChange.isPending} onChange={(on) => void changeStatus(u, on)} />
            </label>
            <Button aria-label={`Edit ${u.name || u.email}`} onClick={() => setEditing(u)} className="!px-4">
              <HiPencil aria-hidden /> Edit
            </Button>
            <Button variant="danger" aria-label={`Delete ${u.name || u.email}`} disabled={removal.isPending} onClick={() => void remove(u)} className="!px-4">
              <PiTrashBold aria-hidden /> Delete
            </Button>
          </div>
        ),
    },
  ];

  const byRole = data?.byRole ?? {};
  const totalUsers = LIST_ROLES.reduce((sum, r) => sum + (byRole[r.value] ?? 0), 0);

  return (
    <AppShell>
      <PageHeader
        title="User Management"
        subtitle="Admin and sales staff who sign in to the portal, and their role."
        actions={
          <Button variant="primary" onClick={() => setAdding(true)} className="gap-2">
            <PiUserPlusBold aria-hidden /> Add user
          </Button>
        }
      />

      {/* Role summary: one card, a tile per role. Tapping a tile filters the list below. */}
      <div className="mb-4 grid grid-cols-2 overflow-hidden rounded-[20px] border border-[var(--line)] bg-[var(--surface)] lg:grid-cols-4">
        {[
          { key: 'all' as const, label: 'All users', n: totalUsers, Icon: PiUsersThreeBold, chip: 'bg-[#f1f5f9] text-[#334155] dark:bg-white/10 dark:text-white' },
          ...STAT_ROLES.map((r) => ({
            key: r.value,
            label: `${r.label}s`,
            n: byRole[r.value] ?? 0,
            Icon: r.value === 'ADMIN' ? PiShieldCheckBold : r.value === 'SALES_MANAGER' ? PiChartLineUpBold : PiBriefcaseBold,
            chip:
              r.value === 'ADMIN'
                ? 'bg-[#f3e8ff] text-[#7c3aed] dark:bg-[#7c3aed]/20 dark:text-[#c4b5fd]'
                : r.value === 'SALES_MANAGER'
                  ? 'bg-[#e0f2fe] text-[#0369a1] dark:bg-[#0369a1]/25 dark:text-[#7dd3fc]'
                  : 'bg-[#fef3c7] text-[#b45309] dark:bg-[#b45309]/25 dark:text-[#fcd34d]',
          })),
        ].map((s, i) => {
          const active = role === s.key;
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => setRole(active && s.key !== 'all' ? 'all' : s.key)}
              aria-pressed={active}
              className={`flex items-center gap-3 px-4 py-4 text-left transition-colors sm:px-5 sm:py-5 ${i % 2 === 1 ? 'border-l border-[var(--line)]' : ''} ${i >= 2 ? 'border-t border-[var(--line)] lg:border-t-0' : ''} ${i === 2 ? 'lg:border-l' : ''} ${active ? 'bg-[var(--inner)]' : 'hover:bg-[var(--inner)]/60'}`}
            >
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${s.chip}`}>
                <s.Icon aria-hidden className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block text-2xl font-bold leading-none tabular-nums text-[var(--ink)] sm:text-3xl">{data ? s.n : '–'}</span>
                <span className="mt-1.5 block truncate text-sm font-medium text-[var(--muted)]">{s.label}</span>
              </span>
            </button>
          );
        })}
      </div>

      <Toolbar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search name or email" />
        <Select
          value={role}
          onChange={(v) => setRole(v as typeof role)}
          options={[{ value: 'all', label: 'All roles' }, ...LIST_ROLES.map((r) => ({ value: r.value, label: r.label }))]}
        />
        <Select
          value={status}
          onChange={(v) => setStatus(v as typeof status)}
          options={[
            { value: 'all', label: 'All statuses' },
            { value: 'ACTIVE', label: 'Active' },
            { value: 'SUSPENDED', label: 'Inactive' },
          ]}
        />
      </Toolbar>

      <DataTable
        columns={columns}
        rows={data?.items ?? []}
        rowKey={(u) => u.id}
        loading={isLoading}
        failed={isError}
        onRetry={() => void refetch()}
        stale={isPlaceholderData}
        empty={settledSearch || role !== 'all' || status !== 'all' ? 'No user matches.' : 'No users yet.'}
        paging={{ page, pageSize: data?.pageSize ?? 20, total: data?.total ?? 0, onPage: setPage }}
      />

      {adding && (
        <AddUserModal
          onClose={() => setAdding(false)}
          onCreated={(result) => {
            setAdding(false);
            setCreated(result);
          }}
        />
      )}
      {editing && <EditUserModal user={editing} onClose={() => setEditing(null)} />}
      {created && <PasswordModal user={created.user} password={created.tempPassword} onClose={() => setCreated(null)} />}
    </AppShell>
  );
}

/** Opens the Activity Log with this user's activity only. */
function ActivityLink({ user }: { user: PortalUser }) {
  const who = user.name || user.email;
  return (
    <Link
      to={`/admin/activity?${new URLSearchParams({ user: user.id, name: who })}`}
      aria-label={`Activity of ${who}`}
      className="inline-flex h-11 items-center gap-1.5 rounded-full bg-[var(--surface)] px-4 text-sm font-bold text-[var(--ink)] ring-1 ring-inset ring-[var(--line)] transition-colors hover:bg-[var(--inner)]"
    >
      <PiPulseBold aria-hidden /> Activity
    </Link>
  );
}


/** A phone number: digits, spaces or dashes, with an optional + in front. */
const PHONE = /^\+?[0-9][0-9 -]{8,16}[0-9]$/;

function AddUserModal({ onClose, onCreated }: { onClose: () => void; onCreated: (r: { user: PortalUser; tempPassword?: string }) => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<Omit<NewUser, 'password'>>({ name: '', email: '', phone: '', role: 'SALES_EXECUTIVE' });
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [tried, setTried] = useState(false);
  const [coupon, setCoupon] = useState('');
  const isSales = SALES_ROLES.includes(form.role);

  const problems = {
    name: form.name.trim() ? null : 'Type the name.',
    email: EMAIL.test(form.email.trim()) ? null : 'Type a valid email.',
    phone: !form.phone.trim() ? 'Type the company number.' : PHONE.test(form.phone.trim()) ? null : 'Type a valid phone number.',
    password: passwordProblem(password),
    coupon: isSales ? couponProblem(coupon) : null,
  };
  const valid = !Object.values(problems).some(Boolean);

  const save = useMutation({
    mutationFn: async () => {
      const made = await usersApi.createUser({
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        role: form.role,
        password,
      });
      if (isSales && coupon) {
        // The user is already added: a refused code must not hide that.
        await couponsApi.setCoupon(made.user.id, coupon).catch((err) => void showAlert('warning', `The user was added, but the coupon code was not saved: ${errorText(err)} Set it in Edit.`));
      }
      return made;
    },
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['users'] });
      void qc.invalidateQueries({ queryKey: ['incentives'] });
      onCreated(r);
    },
  });
  const submit = () => {
    setTried(true);
    if (valid) save.mutate();
  };
  const show = (k: keyof typeof problems) => tried && problems[k] && <p className="mt-1.5 text-sm text-red-600">{problems[k]}</p>;
  const textBox = 'h-12 w-full rounded-2xl border border-[var(--field-border)] bg-[var(--surface)] px-4 text-base text-[var(--ink)] outline-none placeholder:text-[var(--muted)] focus:border-[var(--ink)] focus:ring-1 focus:ring-[var(--ink)]';
  const label = 'mb-1.5 block text-sm font-bold text-[var(--ink)]';

  return (
    <Modal
      title="Add user"
      wide
      onClose={onClose}
      closeOutside={false}
      footer={
        <>
          <Button onClick={onClose} className="h-11 px-5">Cancel</Button>
          <Button variant="primary" disabled={save.isPending} onClick={submit} className="h-11 gap-2 px-6 !font-bold">
            <PiUserPlusBold aria-hidden /> {save.isPending ? 'Adding…' : 'Add user'}
          </Button>
        </>
      }
    >
      <form
        className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className="block">
          <span className={label}>Full name</span>
          <input value={form.name} maxLength={120} autoComplete="off" onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Priya Nair" className={textBox} />
          {show('name')}
        </label>
        <label className="block">
          <span className={label}>Email</span>
          <input type="email" value={form.email} maxLength={200} autoComplete="off" onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@example.com" className={textBox} />
          {show('email')}
        </label>
        <label className="block">
          <span className={label}>Company number</span>
          <input type="tel" inputMode="tel" value={form.phone} maxLength={20} autoComplete="off" onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="e.g. 98765 43210" className={textBox} />
          {show('phone')}
        </label>

        <div className="sm:col-span-2">
          <ChoiceBox label="Role" value={form.role} onChange={(v) => setForm({ ...form, role: v as UserRole })}>
            {ADD_ROLES.map((r) => (
              <option key={r.value} value={r.value}>{r.label}</option>
            ))}
          </ChoiceBox>
          <p className="mt-1.5 text-sm text-[var(--muted)]">{ROLES.find((r) => r.value === form.role)?.hint}</p>
        </div>
        {isSales && <CouponField value={coupon} onChange={setCoupon} problem={tried ? problems.coupon : null} note="Optional. Agents and agencies type it at checkout, and their bookings count for this person." />}
        <div className="sm:col-span-2">
          <label htmlFor="new-user-password" className={label}>
            Password
          </label>
          <div className="relative">
            <input
              id="new-user-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              maxLength={128}
              autoComplete="new-password"
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Type a password"
              className={`${textBox} pr-12`}
            />
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((v) => !v)}
              className="absolute inset-y-0 right-2 my-auto flex h-9 w-9 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--inner)] hover:text-[var(--ink)]"
            >
              {showPassword ? <PiEyeSlashBold aria-hidden /> : <PiEyeBold aria-hidden />}
            </button>
          </div>
          <PasswordChecklist password={password} className="mt-2" />
          {show('password')}
          <p className="mt-1.5 text-sm text-[var(--muted)]">The user must change it at first sign-in.</p>
        </div>

        {save.isError && <p role="alert" className="text-sm text-red-600 sm:col-span-2">{errorText(save.error)}</p>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function PasswordModal({ user, password, onClose }: { user: PortalUser; password?: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Modal title="User added" onClose={onClose} closeOutside={false} footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      <p className="text-sm text-[var(--muted)]">
        {password ? `Share these sign-in details with ${user.name || 'the user'}. The password is shown only this once.` : `Share the email and the password you typed with ${user.name || 'the user'}.`}
      </p>
      <div className="mt-3 space-y-2 rounded-xl border border-[#d9de4f] bg-[#eef36b]/25 p-4 text-sm">
        <div><span className="text-[var(--muted)]">Role:</span> <span className="font-bold">{roleLabel(user.role)}{user.agencyName ? ` · ${user.agencyName}` : ''}</span></div>
        <div><span className="text-[var(--muted)]">Email:</span> <span className="font-bold">{user.email}</span></div>
        {password && (
        <div className="flex items-center gap-2">
          <span className="text-[var(--muted)]">Password:</span> <span className="font-mono text-base font-bold">{password}</span>
          <button
            type="button"
            onClick={() => void navigator.clipboard.writeText(password).then(() => setCopied(true))}
            className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3 py-1 text-xs font-bold"
          >
            <PiCopyBold aria-hidden /> {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
        )}
      </div>
    </Modal>
  );
}

const STAFF_ROLES: UserRole[] = ['ADMIN', 'SALES_MANAGER', 'SALES_EXECUTIVE'];

function EditUserModal({ user, onClose }: { user: PortalUser; onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(user.name ?? '');
  const [phone, setPhone] = useState(user.phone ?? '');
  const phoneProblem = !phone.trim() ? 'Type the company number.' : PHONE.test(phone.trim()) ? null : 'Type a valid phone number.';
  const [role, setRole] = useState<UserRole>(user.role);
  const [tried, setTried] = useState(false);
  const canChangeRole = STAFF_ROLES.includes(user.role);
  const nameProblem = name.trim() ? null : 'Type the name.';
  const isSales = SALES_ROLES.includes(role);
  const { data: incentives } = useQuery({ queryKey: ['incentives'], queryFn: couponsApi.listIncentives, enabled: canChangeRole });
  const currentCode = incentives?.agents.find((a) => a.userId === user.id)?.code ?? '';
  const [typedCode, setTypedCode] = useState<string | null>(null);
  const coupon = typedCode ?? currentCode;
  const codeProblem = isSales ? couponProblem(coupon) : null;

  const save = useMutation({
    mutationFn: async () => {
      await usersApi.updateUser(user.id, {
        name: name.trim(),
        phone: phone.trim(),
        ...(canChangeRole && role !== user.role && { role: role as 'ADMIN' | 'SALES_MANAGER' | 'SALES_EXECUTIVE' }),
      });
      if (isSales && coupon && coupon !== currentCode) await couponsApi.setCoupon(user.id, coupon);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['users'] });
      void qc.invalidateQueries({ queryKey: ['incentives'] });
      void showToast('success', 'User updated');
      onClose();
    },
  });
  const submit = () => {
    setTried(true);
    if (!nameProblem && !phoneProblem && !codeProblem) save.mutate();
  };
  const textBox = 'h-12 w-full rounded-2xl border border-[var(--field-border)] bg-[var(--surface)] px-4 text-base text-[var(--ink)] outline-none placeholder:text-[var(--muted)] focus:border-[var(--ink)] focus:ring-1 focus:ring-[var(--ink)]';

  return (
    <Modal
      title="Edit user"
      onClose={onClose}
      closeOutside={false}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={save.isPending} onClick={submit}>
            {save.isPending ? 'Saving…' : 'Save changes'}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className="block">
          <span className="mb-1.5 block text-sm font-bold text-[var(--ink)]">Full name</span>
          <input value={name} maxLength={120} autoComplete="off" onChange={(e) => setName(e.target.value)} className={textBox} />
          {tried && nameProblem && <p className="mt-1.5 text-sm text-red-600">{nameProblem}</p>}
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-bold text-[var(--ink)]">Company number</span>
          <input type="tel" inputMode="tel" value={phone} maxLength={20} autoComplete="off" onChange={(e) => setPhone(e.target.value)} placeholder="e.g. 98765 43210" className={textBox} />
          {tried && phoneProblem && <p className="mt-1.5 text-sm text-red-600">{phoneProblem}</p>}
        </label>
        <div>
          <span className="mb-1.5 block text-sm font-bold text-[var(--ink)]">Email</span>
          <p className="text-base text-[var(--muted)]">{user.email}</p>
        </div>
        {canChangeRole ? (
          <div>
            <ChoiceBox label="Role" value={role} onChange={(v) => setRole(v as UserRole)}>
              {ADD_ROLES.map((r) => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </ChoiceBox>
            <p className="mt-1.5 text-sm text-[var(--muted)]">{ROLES.find((r) => r.value === role)?.hint}</p>
          </div>
        ) : (
          <div>
            <span className="mb-1.5 block text-sm font-bold text-[var(--ink)]">Role</span>
            <p className="text-base text-[var(--ink)]">
              {roleLabel(user.role)}
              {user.agencyName ? ` · ${user.agencyName}` : ''}
            </p>
            <p className="mt-1 text-sm text-[var(--muted)]">Agency and agent roles come from agency onboarding.</p>
          </div>
        )}
        {canChangeRole && isSales && (
          <CouponField
            value={coupon}
            onChange={setTypedCode}
            problem={tried ? codeProblem : null}
            note={currentCode && coupon !== currentCode ? `${currentCode} will stop working at checkout. Bookings made with it still count.` : 'Agents and agencies type it at checkout, and their bookings count for this person.'}
          />
        )}
        {save.isError && <p role="alert" className="text-sm text-red-600">{errorText(save.error)}</p>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

const SALES_ROLES: UserRole[] = ['SALES_MANAGER', 'SALES_EXECUTIVE'];
const COUPON_PATTERN = /^[A-Z0-9][A-Z0-9-]{2,19}$/;
const couponProblem = (code: string) => (!code || COUPON_PATTERN.test(code) ? null : 'A coupon code has 3 to 20 letters, numbers or dashes.');

/** The sales person's coupon code: agents and agencies type it at checkout. */
function CouponField({ value, onChange, problem, note }: { value: string; onChange: (v: string) => void; problem: string | null; note: string }) {
  return (
    <div className="sm:col-span-2">
      <label htmlFor="user-coupon" className="mb-1.5 block text-sm font-bold text-[var(--ink)]">
        Coupon code
      </label>
      <input
        id="user-coupon"
        value={value}
        maxLength={20}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value.toUpperCase().replace(/\s/g, ''))}
        placeholder="e.g. KERALA25"
        className="h-12 w-full rounded-2xl border border-[var(--field-border)] bg-[var(--surface)] px-4 font-mono text-base font-bold tracking-wider text-[var(--ink)] outline-none placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-[var(--muted)] focus:border-[var(--ink)] focus:ring-1 focus:ring-[var(--ink)]"
      />
      {problem ? <p className="mt-1.5 text-sm text-red-600">{problem}</p> : <p className="mt-1.5 text-sm text-[var(--muted)]">{note}</p>}
    </div>
  );
}
