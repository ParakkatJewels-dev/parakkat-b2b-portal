import { useState } from 'react';
import { create } from 'zustand';
import { Button, Field, Input, Modal } from '../components/ui/kit';
import { showToast } from '../lib/alerts';
import * as authApi from '../api/auth.api';
import { useAuthStore } from '../store/authStore';
import { AlertMessage } from '../components/ui/AlertMessage';

/**
 * v3 §10.2 — self-service password change. Enforces the password policy client-
 * side for fast feedback (the server re-validates), then refreshes the in-memory
 * session with the tokens the endpoint returns (other sessions are revoked).
 */
const RULES: { test: (pw: string) => boolean; label: string }[] = [
  { test: (pw) => pw.length >= 10, label: 'At least 10 characters' },
  { test: (pw) => /[A-Z]/.test(pw), label: 'An upper-case letter' },
  { test: (pw) => /[a-z]/.test(pw), label: 'A lower-case letter' },
  { test: (pw) => /\d/.test(pw), label: 'A digit' },
  { test: (pw) => /[^A-Za-z0-9]/.test(pw), label: 'A symbol' },
];

export function ChangePasswordCard() {
  const setSession = useAuthStore((s) => s.setSession);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const unmet = RULES.filter((r) => !r.test(next));
  const canSubmit = current !== '' && next !== '' && next === confirm && unmet.length === 0 && !busy;

  async function submit() {
    setError(null);
    setDone(false);
    if (next !== confirm) { setError('New passwords do not match.'); return; }
    setBusy(true);
    try {
      const { user, accessToken } = await authApi.changePassword(current, next);
      setSession(accessToken, user);
      setCurrent(''); setNext(''); setConfirm(''); setDone(true);
    } catch (e) {
      setError((e as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'Could not change password');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-md rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-3 text-sm font-semibold text-slate-700">Change password</div>
      <AlertMessage message={error} onClose={() => setError(null)} />
      <AlertMessage type="success" message={done && 'Password updated. Other devices have been signed out.'} onClose={() => setDone(false)} />
      <div className="space-y-3">
        <Field label="Current password"><Input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>
        <Field label="New password"><Input type="password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
        <Field label="Confirm new password"><Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
        {next !== '' && unmet.length > 0 && (
          <ul className="space-y-0.5 text-xs text-slate-500">
            {RULES.map((r) => (
              <li key={r.label} className={r.test(next) ? 'text-green-600' : 'text-slate-400'}>
                {r.test(next) ? '✓' : '○'} {r.label}
              </li>
            ))}
          </ul>
        )}
        <div className="pt-1"><Button variant="primary" disabled={!canSubmit} onClick={submit}>{busy ? 'Updating…' : 'Update password'}</Button></div>
      </div>
    </div>
  );
}

/** v3 §10.2 — prompt shown while the signed-in user still has a temporary password. */
export function MustChangePasswordBanner() {
  const user = useAuthStore((s) => s.user);
  if (!user?.mustChangePassword) return null;
  return (
    <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
      For your security, please change your temporary password below before continuing.
    </div>
  );
}

/** Opens the "Change password" window from any account menu; AppShell shows it. */
export const usePasswordWindow = create<{ open: boolean }>(() => ({ open: false }));
export const openPasswordWindow = () => usePasswordWindow.setState({ open: true });

/** "Change password" for every role: current password, new password, and the new one again. */
export function ChangePasswordModal() {
  const open = usePasswordWindow((s) => s.open);
  const setSession = useAuthStore((s) => s.setSession);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!open) return null;

  const close = () => {
    usePasswordWindow.setState({ open: false });
    setCurrent(''); setNext(''); setConfirm(''); setError(null); setShow(false);
  };
  const unmet = RULES.filter((r) => !r.test(next));
  const mismatch = confirm !== '' && next !== confirm;
  const canSubmit = current !== '' && next !== '' && next === confirm && unmet.length === 0 && !busy;

  async function submit() {
    if (!canSubmit) return;
    setError(null);
    setBusy(true);
    try {
      const { user, accessToken } = await authApi.changePassword(current, next);
      setSession(accessToken, user);
      close();
      void showToast('success', 'Password changed. Other devices have been signed out.');
    } catch (e) {
      setError((e as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'Could not change the password. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  const type = show ? 'text' : 'password';
  return (
    <Modal
      title="Change password"
      onClose={close}
      closeOutside={false}
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button variant="primary" disabled={!canSubmit} onClick={() => void submit()}>{busy ? 'Saving…' : 'Change password'}</Button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="space-y-3">
        <AlertMessage message={error} onClose={() => setError(null)} />
        <Field label="Current password"><Input type={type} autoComplete="current-password" autoFocus value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>
        <Field label="New password"><Input type={type} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
        {next !== '' && unmet.length > 0 && (
          <ul className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs">
            {RULES.map((r) => (
              <li key={r.label} className={r.test(next) ? 'text-green-600' : 'text-[var(--muted)]'}>{r.test(next) ? '✓' : '○'} {r.label}</li>
            ))}
          </ul>
        )}
        <Field label="Confirm new password"><Input type={type} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
        {mismatch && <p className="text-xs text-[#d93036]">The new passwords do not match.</p>}
        <label className="flex items-center gap-2 text-sm text-[var(--muted)]">
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" /> Show passwords
        </label>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
