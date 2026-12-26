import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PiCaretUpBold, PiKeyBold, PiSignOutBold, PiUserCircleBold, PiUserPlusBold } from 'react-icons/pi';
import { openPasswordWindow } from '../../shared/ChangePasswordCard';
import * as authApi from '../../api/auth.api';
import { Link } from '../../lib/router';
import type { AuthUser } from '../../types/auth';

const ROLE: Record<string, string> = { ADMIN: 'Admin', VERIFIER: 'Verifier', AGENCY: 'Agency', AGENT: 'Agent' };
const STAFF: Record<string, string> = { SALES_MANAGER: 'Sales Manager', SALES_EXECUTIVE: 'Sales Executive' };
const PROFILE: Record<string, string> = { AGENCY: '/agency/profile', AGENT: '/agent/profile' };
const ITEM = 'flex w-full items-center gap-3 rounded-[12px] px-3 py-2.5 text-left text-sm transition-colors hover:bg-[var(--inner)]';

/** The signed-in user as one capsule at the foot of the sidebar; opens a small account menu. */
export function UserCapsule({ user, onLogout }: { user: AuthUser; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  // Signing in returns only the basics, so the name is read from the profile.
  const { data: profile } = useQuery({
    queryKey: ['me', user.id],
    queryFn: authApi.getMe,
    enabled: user.name === undefined,
    staleTime: 5 * 60_000,
  });
  const staffRole = user.staffRole ?? profile?.staffRole;
  const role = (staffRole && STAFF[staffRole]) || (ROLE[user.role] ?? user.role);
  const name = user.name || profile?.name || role;
  const profilePath = PROFILE[user.role];

  // Several users can be signed in side by side, one per tab, so each tab is named after its role.
  useEffect(() => {
    const before = document.title;
    const title = `${role} | Parakkat B2B`;
    const apply = () => {
      if (document.title !== title) document.title = title;
    };
    apply();
    // Next.js puts the page's own title back after each page change.
    const watcher = new MutationObserver(apply);
    watcher.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      watcher.disconnect();
      document.title = before;
    };
  }, [role]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative mx-3 mb-3 mt-2">
      {open && (
        <div className="absolute inset-x-0 bottom-full z-10 mb-2 rounded-[18px] border border-[var(--line)] bg-[var(--surface)] p-1.5 text-[var(--ink)] shadow-xl">
          {profilePath && (
            <Link to={profilePath} onClick={() => setOpen(false)} className={ITEM}>
              <PiUserCircleBold aria-hidden className="h-[18px] w-[18px]" />
              Profile
            </Link>
          )}
          <button type="button" onClick={() => { setOpen(false); openPasswordWindow(); }} className={ITEM}>
            <PiKeyBold aria-hidden className="h-[18px] w-[18px]" />
            Change password
          </button>
          {/* A sign-in gets its own slot (see store/sessionSlot.ts), so this tab stays signed in. */}
          <a href="/login" target="_blank" rel="noopener" onClick={() => setOpen(false)} className={ITEM}>
            <PiUserPlusBold aria-hidden className="h-[18px] w-[18px] shrink-0" />
            Sign in as another user
          </a>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onLogout();
            }}
            className={`${ITEM} text-[#d93036] dark:text-[#ff8a8e]`}
          >
            <PiSignOutBold aria-hidden className="h-[18px] w-[18px]" />
            Log out
          </button>
        </div>
      )}
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`Account: ${name}, ${user.email}`}
        title={user.email}
        className="flex w-full items-center gap-2.5 rounded-full border border-[#151515]/30 bg-[var(--accent-fill)] p-1.5 pr-4 text-left text-[#151515] transition-[filter] hover:brightness-95"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#151515] text-sm font-semibold text-[#fff]">
          {(user.name || profile?.name || user.email).slice(0, 2).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-sm font-semibold">{name}</span>
          <span className="-mt-1 block truncate text-xs text-[#151515]/75">{user.email}</span>
        </span>
        <PiCaretUpBold aria-hidden className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
    </div>
  );
}
