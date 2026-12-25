import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '../../lib/router';
import { useAuth } from '../../hooks/useAuth';
import * as notificationApi from '../../api/notification.api';
import type { Notification } from '../../api/notification.api';
import { Icons } from './icons';

type Role = 'ADMIN' | 'VERIFIER' | 'AGENCY' | 'AGENT';

/** Where a notification leads when it is opened. */
function linkFor(n: Notification, role: Role): string {
  const staff = role === 'ADMIN' || role === 'VERIFIER';
  switch (n.entityType) {
    case 'AgencyApplication':
    case 'Application':
      return staff && n.entityId ? `/admin/applications/${n.entityId}` : '';
    case 'Booking':
      return staff ? '/admin/bookings' : role === 'AGENT' ? '/agent/bookings' : '/agency/bookings';
    case 'Invoice':
    case 'Payment':
      return staff ? '/admin/finance' : role === 'AGENCY' ? '/agency/payments' : '';
    case 'Agency':
      return staff && n.entityId ? `/admin/agencies/${n.entityId}` : '';
    default:
      return '';
  }
}

function inboxPath(role: Role): string {
  if (role === 'AGENCY') return '/agency/notifications';
  if (role === 'AGENT') return '/agent/notifications';
  return '/admin/notifications';
}

function ago(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/** The bell in the top bar: a red count of unread items and a short list that opens on click. */
export function NotificationBell({ className }: { className: string }) {
  const { user } = useAuth();
  const role = (user?.role ?? 'AGENT') as Role;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const { data } = useQuery({
    queryKey: ['notifications'],
    queryFn: notificationApi.listNotifications,
    enabled: Boolean(user),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  const items = data?.items ?? [];
  const unread = data?.unread ?? 0;

  const refresh = () => qc.invalidateQueries({ queryKey: ['notifications'] });
  const readOne = useMutation({ mutationFn: (id: string) => notificationApi.markRead(id), onSuccess: refresh });
  const readAll = useMutation({ mutationFn: () => notificationApi.markAllRead(), onSuccess: refresh });

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const openItem = (n: Notification) => {
    if (!n.read) readOne.mutate(n.id);
    const to = linkFor(n, role);
    setOpen(false);
    if (to) navigate(to);
  };

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        className={`${className} relative`}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Icons.bell className="h-[18px] w-[18px]" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#d93036] px-1 text-[11px] font-bold leading-none text-white tabular-nums">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="fixed inset-x-3 top-[72px] z-50 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-[calc(100%+8px)] sm:w-[380px]"
        >
          <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-3">
            <div>
              <div className="text-base font-bold text-[var(--ink)]">Notifications</div>
              <div className="text-xs text-[var(--muted)]">{unread > 0 ? `${unread} unread` : 'All caught up'}</div>
            </div>
            {unread > 0 && (
              <button
                type="button"
                disabled={readAll.isPending}
                onClick={() => readAll.mutate()}
                className="rounded-full px-3 py-1.5 text-xs font-bold text-[var(--ink)] transition-colors hover:bg-[var(--inner)] disabled:opacity-50"
              >
                Mark all read
              </button>
            )}
          </div>

          {items.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-[var(--muted)]">No notifications yet</div>
          ) : (
            <ul className="max-h-[60vh] overflow-y-auto sm:max-h-[420px]">
              {items.slice(0, 15).map((n) => (
                <li key={n.id} className="border-b border-[var(--line)] last:border-b-0">
                  <button
                    type="button"
                    onClick={() => openItem(n)}
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--inner)] ${n.read ? '' : 'bg-[#eef36b]/15'}`}
                  >
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? 'bg-transparent' : 'bg-[#d93036]'}`} />
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-sm ${n.read ? 'font-medium text-[var(--muted)]' : 'font-bold text-[var(--ink)]'}`}>{n.title}</span>
                      <span className="mt-0.5 block text-[11px] text-[var(--muted)]">{ago(n.createdAt)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              navigate(inboxPath(role));
            }}
            className="block w-full border-t border-[var(--line)] px-4 py-3 text-center text-sm font-bold text-[var(--ink)] transition-colors hover:bg-[var(--inner)]"
          >
            See all notifications
          </button>
        </div>
      )}
    </div>
  );
}
