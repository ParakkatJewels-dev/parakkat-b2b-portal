import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PiArrowLeftBold, PiCaretRightBold, PiKeyBold, PiSignOutBold, PiUserCircleBold, PiUserPlusBold } from 'react-icons/pi';
import { openPasswordWindow } from '../../shared/ChangePasswordCard';
import * as authApi from '../../api/auth.api';
import { Link } from '../../lib/router';
import type { AuthUser } from '../../types/auth';
import { Icons } from './icons';
import type { NavNode } from './AppShell';
import { ThemeToggle } from '../ThemeToggle';
import { useAssistantStore } from '../../store/assistantStore';

const ROLE: Record<string, string> = { ADMIN: 'Admin', VERIFIER: 'Verifier', AGENCY: 'Agency', AGENT: 'Agent' };
const STAFF: Record<string, string> = { SALES_MANAGER: 'Sales Manager', SALES_EXECUTIVE: 'Sales Executive' };
const PROFILE: Record<string, string> = { AGENCY: '/agency/profile', AGENT: '/agent/profile' };

/** Shorter names for the small shortcut tiles. */
const SHORT: Record<string, string> = {
  'Property Search': 'Search',
  'CRS Synchronization': 'CRS Sync',
  'Agency Management': 'Agencies',
  'Agent Management': 'Agents',
  'Allocation Chart': 'Allocation',
  'Property Management': 'Properties',
  'Pricing Management': 'Pricing',
};

const ROW = 'flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold text-[var(--ink)] transition-colors active:bg-[var(--inner)]';
const ICON_BOX = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--inner)] text-[var(--ink)]';
const CARD = 'overflow-hidden rounded-[20px] border border-[var(--line)] bg-[var(--surface)] divide-y divide-[var(--line)]';

function Badge({ count }: { count: number }) {
  if (count <= 0) return null;
  return <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#d93036] px-1.5 text-[11px] font-bold tabular-nums text-white">{count}</span>;
}

/**
 * The phone menu, laid out like an app's account page: a tinted header with the person,
 * four shortcut tiles, then the rest of the pages as rows with an arrow, grouped in cards.
 */
export function MobileMenu({
  user,
  nodes,
  badgeCount,
  isActive,
  onClose,
  onLogout,
  hasAssistant,
}: {
  user: AuthUser;
  nodes: NavNode[];
  badgeCount: (n: NavNode) => number;
  isActive: (to?: string) => boolean;
  onClose: () => void;
  onLogout: () => void;
  hasAssistant: boolean;
}) {
  const { data: profile } = useQuery({ queryKey: ['me', user.id], queryFn: authApi.getMe, enabled: user.name === undefined, staleTime: 5 * 60_000 });
  const staffRole = user.staffRole ?? profile?.staffRole;
  const role = (staffRole && STAFF[staffRole]) || (ROLE[user.role] ?? user.role);
  const name = user.name || profile?.name || role;
  const setAssistant = useAssistantStore((s) => s.setOpen);

  // The page behind does not scroll while the menu is open; Escape closes it.
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = before;
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const leaves = nodes.flatMap((n) => (n.children ? n.children : [n])).filter((n) => n.to);
  // Booking is the main job, so it gets its own card at the top.
  const booking = leaves.find((n) => n.to === '/admin/quick-booking') ?? leaves.find((n) => n.to === '/book');
  const tiles = leaves.filter((n) => n !== booking).slice(0, 4);
  const inTiles = new Set([...tiles.map((t) => t.to), booking?.to]);
  const loose = nodes.filter((n) => !n.children && n.to && !inTiles.has(n.to));
  const groups = nodes
    .filter((n) => n.children)
    .map((g) => ({ ...g, children: g.children!.filter((c) => c.to && !inTiles.has(c.to)) }))
    .filter((g) => g.children.length > 0);

  const row = (n: NavNode) => {
    const Icon = n.icon ? Icons[n.icon] : null;
    const active = isActive(n.to);
    return (
      <Link key={n.to} to={n.to!} onClick={onClose} className={`${ROW} ${active ? 'bg-[var(--inner)]' : ''}`} aria-current={active ? 'page' : undefined}>
        <span className={ICON_BOX}>{Icon && <Icon className="h-[18px] w-[18px]" />}</span>
        <span className="min-w-0 flex-1 truncate">{n.label}</span>
        <Badge count={badgeCount(n)} />
        <PiCaretRightBold aria-hidden className="h-4 w-4 shrink-0 text-[var(--muted)]" />
      </Link>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Menu"
      className="portal fixed inset-0 z-50 overflow-y-auto bg-[var(--canvas)] lg:hidden"
    >
      {/* Header: the signed-in person */}
      {/* A grey panel with a curved bottom edge, fixed at the top of the menu. */}
      {/* The back button stays in place; the header scrolls away with the menu. */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close menu"
        className="fixed left-3 top-3 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] active:bg-[var(--inner)]"
      >
        <PiArrowLeftBold className="h-5 w-5" />
      </button>
      <header className="rounded-b-[28px] border-b border-[var(--line)] bg-[var(--surface)] px-5 pb-4 pt-[60px] text-[var(--ink)]">
        <div className="flex items-center gap-3">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-[var(--field-border)] bg-[var(--inner)] text-lg font-bold text-[var(--ink)]">
            {name.slice(0, 2).toUpperCase()}
          </span>
          <div className="min-w-0">
            <div className="truncate text-2xl font-bold leading-none">{name}</div>
            <div className="mt-1 truncate text-sm leading-none text-[var(--muted)]">{user.email}</div>
          </div>
        </div>
      </header>

      <div className="space-y-3 px-4 pb-10 pt-4">
        {booking && (
          <Link
            to={booking.to!}
            onClick={onClose}
            className="flex items-center gap-3 rounded-[20px] bg-[#151515] p-4 text-white active:opacity-90"
            aria-current={isActive(booking.to) ? 'page' : undefined}
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#eef36b] text-[#151515]">
              {booking.icon ? (() => { const B = Icons[booking.icon]; return <B className="h-6 w-6" />; })() : <Icons.quickBooking className="h-6 w-6" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-bold">{booking.to === '/book' ? 'Book a room' : booking.label}</span>
              <span className="block truncate text-xs text-white/70">Check rooms and book for a guest</span>
            </span>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#eef36b] text-[#151515]">
              <PiCaretRightBold className="h-4 w-4" aria-hidden />
            </span>
          </Link>
        )}

        {/* Shortcut tiles */}
        <div className="grid grid-cols-4 rounded-[20px] border border-[var(--line)] bg-[var(--surface)] px-1 py-3">
          {tiles.map((t) => {
            const Icon = t.icon ? Icons[t.icon] : null;
            const count = badgeCount(t);
            return (
              <Link key={t.to} to={t.to!} onClick={onClose} className="flex min-w-0 flex-col items-center gap-1.5 px-1 text-center" aria-current={isActive(t.to) ? 'page' : undefined}>
                <span className={`relative flex h-11 w-11 items-center justify-center rounded-2xl ${isActive(t.to) ? 'bg-[#151515] text-[#eef36b]' : 'bg-[var(--inner)] text-[var(--ink)]'}`}>
                  {Icon && <Icon className="h-5 w-5" />}
                  {count > 0 && <span className="absolute -right-1.5 -top-1.5"><Badge count={count} /></span>}
                </span>
                <span className="w-full truncate text-xs font-semibold text-[var(--ink)]">{SHORT[t.label] ?? t.label}</span>
              </Link>
            );
          })}
        </div>

        {loose.length > 0 && <div className={CARD}>{loose.map(row)}</div>}

        {groups.map((g) => (
          <section key={g.label}>
            <h2 className="mb-1.5 mt-1 px-2 text-xs font-bold text-[var(--muted)]">{g.label}</h2>
            <div className={CARD}>{g.children.map(row)}</div>
          </section>
        ))}

        <section>
          <h2 className="mb-1.5 mt-1 px-2 text-xs font-bold text-[var(--muted)]">Account</h2>
          <div className={CARD}>
            <div className={`${ROW} py-2.5`}>
              <span className={ICON_BOX}><Icons.settings className="h-[18px] w-[18px]" /></span>
              <span className="flex-1">Theme</span>
              <ThemeToggle />
            </div>
            {hasAssistant && (
              <button
                type="button"
                className={ROW}
                onClick={() => {
                  onClose();
                  setAssistant(true);
                }}
              >
                <span className={ICON_BOX}><Icons.support className="h-[18px] w-[18px]" /></span>
                <span className="flex-1">Ask Parakkat</span>
                <PiCaretRightBold aria-hidden className="h-4 w-4 text-[var(--muted)]" />
              </button>
            )}
            {PROFILE[user.role] && (
              <Link to={PROFILE[user.role]} onClick={onClose} className={ROW}>
                <span className={ICON_BOX}><PiUserCircleBold className="h-[18px] w-[18px]" /></span>
                <span className="flex-1">Profile</span>
                <PiCaretRightBold aria-hidden className="h-4 w-4 text-[var(--muted)]" />
              </Link>
            )}
            <button type="button" onClick={() => { onClose(); openPasswordWindow(); }} className={`${ROW} w-full text-left`}>
              <span className={ICON_BOX}><PiKeyBold className="h-[18px] w-[18px]" /></span>
              <span className="flex-1">Change password</span>
              <PiCaretRightBold aria-hidden className="h-4 w-4 text-[var(--muted)]" />
            </button>
            <a href="/login" target="_blank" rel="noopener" onClick={onClose} className={ROW}>
              <span className={ICON_BOX}><PiUserPlusBold className="h-[18px] w-[18px]" /></span>
              <span className="flex-1">Sign in as another user</span>
              <PiCaretRightBold aria-hidden className="h-4 w-4 text-[var(--muted)]" />
            </a>
            <button
              type="button"
              onClick={() => {
                onClose();
                onLogout();
              }}
              className={`${ROW} text-[#d93036] dark:text-[#ff8a8e]`}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#d93036]/10"><PiSignOutBold className="h-[18px] w-[18px]" /></span>
              <span className="flex-1">Log out</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
