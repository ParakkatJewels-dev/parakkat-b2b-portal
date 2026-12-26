'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { create } from 'zustand';
import { PiBedDuotone, PiHeart, PiHeartBold, PiHeartFill, PiPlusBold } from 'react-icons/pi';
import * as api from '../api/wishlist.api';
import type { Wishlist, WishlistItem, Wishlists } from '../api/wishlist.api';
import { useAuth } from '../hooks/useAuth';
import { showToast } from '../lib/alerts';
import { Photo } from './Photo';

/** What a heart needs to know about a room category to save it. */
export interface SaveableRoom {
  resortId: string;
  roomTypeId: string;
  name: string;
  resortName: string;
  image: string | null;
  /** Set for one room (its key and number); left out for a whole category. */
  roomKey?: string;
  roomNumber?: string;
}

const KEY = ['wishlists'];
const LAST_LIST = 'parakkat:last-wishlist';
const EMPTY: Wishlists = { lists: [] };
/** A room and its category are saved separately, so both must match. */
const same = (a: { resortId: string; roomTypeId: string; roomKey?: string }, b: { resortId: string; roomTypeId: string; roomKey?: string }) =>
  a.resortId === b.resortId && a.roomTypeId === b.roomTypeId && (a.roomKey ?? null) === (b.roomKey ?? null);

/** The open window ("Create wishlist" or "Save to wishlist") and the "Saved to" note, shared by every heart on the page. */
const useWishlistUi = create<{
  sheet: { mode: 'create' | 'pick'; room?: SaveableRoom; moveFrom?: string } | null;
  saved: { listId: string; room: SaveableRoom } | null;
}>(() => ({ sheet: null, saved: null }));

/** Only agents and agencies keep wishlists. */
function useCanSave(): boolean {
  const { user } = useAuth();
  return user?.role === 'AGENT' || user?.role === 'AGENCY';
}

export function useWishlists() {
  const canSave = useCanSave();
  const qc = useQueryClient();
  const query = useQuery({ queryKey: KEY, queryFn: api.getWishlists, enabled: canSave, staleTime: 60_000 });
  const save = useMutation({
    mutationFn: api.saveWishlists,
    onMutate: async (next: Wishlists) => {
      await qc.cancelQueries({ queryKey: KEY });
      const before = qc.getQueryData<Wishlists>(KEY);
      qc.setQueryData(KEY, next);
      return { before };
    },
    onError: (_e, _next, ctx) => {
      if (ctx?.before) qc.setQueryData(KEY, ctx.before);
      void showToast('warning', 'Could not save your wishlist. Please try again.');
    },
  });
  // Guard against an odd answer (an older server, a proxy page): no lists, nothing recent.
  const data: Wishlists = { lists: Array.isArray(query.data?.lists) ? query.data.lists : EMPTY.lists, recent: Array.isArray(query.data?.recent) ? query.data.recent : [] };
  const recent = data.recent ?? [];
  const update = (change: (lists: Wishlist[]) => Wishlist[]) => save.mutate({ lists: change(data.lists), recent });
  /** Puts a room at the front of "Recently viewed", keeping the last 10. */
  const recordView = (room: SaveableRoom) => {
    if (!canSave || !query.isSuccess || (recent[0] && same(recent[0], room))) return;
    save.mutate({ lists: data.lists, recent: [itemOf(room), ...recent.filter((i) => !same(i, room))].slice(0, 10) });
  };
  return { canSave, lists: data.lists, recent, isLoading: query.isLoading, isError: query.isError, update, recordView };
}

const itemOf = (room: SaveableRoom): WishlistItem => ({ ...room, savedAt: new Date().toISOString() });
const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `w${Date.now()}`);

/** The heart on a room photo: tap to save to the last list used, tap again to take it out. */
export function HeartButton({ room, className = '' }: { room: SaveableRoom; className?: string }) {
  const { canSave, lists, update } = useWishlists();
  if (!canSave) return null;
  const savedIn = lists.filter((l) => l.items.some((i) => same(i, room)));
  const saved = savedIn.length > 0;

  const onClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (saved) {
      update((all) => all.map((l) => ({ ...l, items: l.items.filter((i) => !same(i, room)) })));
      useWishlistUi.setState({ saved: null });
      return;
    }
    if (lists.length === 0) {
      useWishlistUi.setState({ sheet: { mode: 'create', room } });
      return;
    }
    const lastId = typeof window !== 'undefined' ? window.localStorage.getItem(LAST_LIST) : null;
    const target = lists.find((l) => l.id === lastId) ?? lists[0];
    update((all) => all.map((l) => (l.id === target.id ? { ...l, items: [itemOf(room), ...l.items] } : l)));
    useWishlistUi.setState({ saved: { listId: target.id, room } });
  };

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={saved}
      aria-label={`${saved ? 'Remove' : 'Save'} ${room.roomNumber ? `room ${room.roomNumber}` : room.name} ${saved ? 'from wishlist' : 'to a wishlist'}`}
      className={`flex h-9 w-9 items-center justify-center rounded-full transition-transform active:scale-90 ${className}`}
    >
      {saved ? (
        <span className="relative h-6 w-6">
          <PiHeartFill aria-hidden className="absolute inset-0 h-6 w-6 text-[#e5484d] drop-shadow-[0_1px_2px_rgba(0,0,0,0.35)]" />
          <PiHeart aria-hidden className="absolute inset-0 h-6 w-6 text-white" />
        </span>
      ) : (
        <span className="relative h-6 w-6">
          <PiHeartFill aria-hidden className="absolute inset-0 h-6 w-6 text-black/25" />
          <PiHeartBold aria-hidden className="absolute inset-0 h-6 w-6 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.35)]" />
        </span>
      )}
    </button>
  );
}

/** The cover of a list: its newest room's photo. */
export function ListCover({ list, className }: { list: Wishlist; className: string }) {
  const image = list.items.find((i) => i.image)?.image;
  return (
    <div className={`flex items-center justify-center overflow-hidden bg-[var(--line)] text-[var(--muted)] ${className}`}>
      {image ? <Photo src={image} alt="" sizes="20vw" className="h-full w-full object-cover" /> : <PiBedDuotone aria-hidden className="h-7 w-7" />}
    </div>
  );
}

/** A bottom sheet on phones, a centred window on bigger screens. Only Cancel closes it. */
function Sheet({ title, children, footer }: { title: string; children: React.ReactNode; footer: React.ReactNode }) {
  return createPortal(
    <div className="portal !bg-transparent fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-black/40" />
      <div role="dialog" aria-modal="true" aria-label={title} className="relative w-full rounded-t-[28px] bg-[var(--surface)] pb-[env(safe-area-inset-bottom)] text-[var(--ink)] animate-pop-in sm:max-w-md sm:rounded-[24px]">
        <h2 className="px-6 pb-2 pt-6 text-center text-lg font-bold">{title}</h2>
        <div className="px-6 py-4">{children}</div>
        <div className="flex items-center justify-between gap-3 border-t border-[var(--line)] px-6 py-4">{footer}</div>
      </div>
    </div>,
    document.body,
  );
}

function CreateSheet({ room, onDone }: { room?: SaveableRoom; onDone: () => void }) {
  const { update } = useWishlists();
  const [name, setName] = useState('');
  const trimmed = name.trim();
  const createList = () => {
    if (!trimmed) return;
    const list: Wishlist = { id: newId(), name: trimmed, createdAt: new Date().toISOString(), items: room ? [itemOf(room)] : [] };
    update((all) => [list, ...all.map((l) => (room ? { ...l, items: l.items.filter((i) => !same(i, room)) } : l))]);
    window.localStorage.setItem(LAST_LIST, list.id);
    useWishlistUi.setState({ saved: room ? { listId: list.id, room } : null });
    onDone();
  };
  return (
    <Sheet
      title="Create wishlist"
      footer={
        <>
          <button type="button" onClick={onDone} className="rounded-lg px-2 py-2 font-bold underline-offset-4 hover:underline">Cancel</button>
          <button type="button" onClick={createList} disabled={!trimmed} className="h-12 rounded-xl bg-[var(--primary)] px-8 font-bold text-[var(--on-primary)] transition-colors disabled:bg-[var(--inner)] disabled:text-[var(--muted)]">Create</button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); createList(); }}>
        <label className="sr-only" htmlFor="wishlist-name">Name</label>
        <input
          id="wishlist-name"
          autoFocus
          value={name}
          maxLength={50}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name"
          className="h-14 w-full rounded-xl border border-[var(--muted)] bg-transparent px-4 text-base text-[var(--ink)] outline-none focus:border-2 focus:border-[var(--ink)]"
        />
        <p className="mt-2 text-xs font-semibold text-[var(--muted)]">{name.length}/50 characters</p>
      </form>
    </Sheet>
  );
}

function PickSheet({ room, onDone }: { room: SaveableRoom; onDone: () => void }) {
  const { lists, update } = useWishlists();
  const pick = (list: Wishlist) => {
    update((all) =>
      all.map((l) => {
        const rest = l.items.filter((i) => !same(i, room));
        return l.id === list.id ? { ...l, items: [itemOf(room), ...rest] } : { ...l, items: rest };
      }),
    );
    window.localStorage.setItem(LAST_LIST, list.id);
    useWishlistUi.setState({ saved: { listId: list.id, room } });
    onDone();
  };
  return (
    <Sheet
      title="Save to wishlist"
      footer={<button type="button" onClick={onDone} className="rounded-lg px-2 py-2 font-bold underline-offset-4 hover:underline">Cancel</button>}
    >
      <ul className="max-h-[50vh] space-y-1 overflow-y-auto">
        <li>
          <button type="button" onClick={() => useWishlistUi.setState({ sheet: { mode: 'create', room } })} className="flex w-full items-center gap-4 rounded-xl p-2 text-left hover:bg-[var(--inner)]">
            <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-[var(--inner)]"><PiPlusBold aria-hidden className="h-5 w-5" /></span>
            <span className="font-bold">Create new wishlist</span>
          </button>
        </li>
        {lists.map((l) => (
          <li key={l.id}>
            <button type="button" onClick={() => pick(l)} className="flex w-full items-center gap-4 rounded-xl p-2 text-left hover:bg-[var(--inner)]">
              <ListCover list={l} className="h-14 w-14 shrink-0 rounded-xl" />
              <span className="min-w-0">
                <span className="block truncate font-bold">{l.name}</span>
                <span className="block text-sm text-[var(--muted)]">{l.items.length} saved</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

/** Mounted once in the page frame: the wishlist windows and the "Saved to … Change" note. */
export function WishlistHost() {
  const { canSave, lists } = useWishlists();
  const sheet = useWishlistUi((s) => s.sheet);
  const saved = useWishlistUi((s) => s.saved);

  useEffect(() => {
    if (!saved) return;
    const t = window.setTimeout(() => useWishlistUi.setState({ saved: null }), 4000);
    return () => window.clearTimeout(t);
  }, [saved]);

  if (!canSave) return null;
  const close = () => useWishlistUi.setState({ sheet: null });
  const savedList = saved ? lists.find((l) => l.id === saved.listId) : undefined;

  return (
    <>
      {sheet?.mode === 'create' && <CreateSheet room={sheet.room} onDone={close} />}
      {sheet?.mode === 'pick' && sheet.room && <PickSheet room={sheet.room} onDone={close} />}
      {saved && savedList && !sheet &&
        createPortal(
          <div className="portal !bg-transparent pointer-events-none fixed inset-x-3 bottom-[calc(max(12px,env(safe-area-inset-bottom))+76px)] z-[55] flex justify-center lg:bottom-6">
            <div role="status" className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl bg-[var(--surface)] p-2 pr-4 text-[var(--ink)] shadow-[0_8px_24px_rgba(0,0,0,0.12)] animate-pop-in">
              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-[var(--line)]">
                {saved.room.image && <Photo src={saved.room.image} alt="" sizes="48px" className="h-full w-full object-cover" />}
              </div>
              <p className="min-w-0 flex-1 truncate text-sm">
                Saved to <span className="font-bold">{savedList.name}</span>
              </p>
              <button type="button" onClick={() => useWishlistUi.setState({ sheet: { mode: 'pick', room: saved.room }, saved: null })} className="text-sm font-bold underline underline-offset-4">
                Change
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

/** Opens the "Create wishlist" window from a page button. */
export const openCreateWishlist = () => useWishlistUi.setState({ sheet: { mode: 'create' } });

/** Adds the room on screen to "Recently viewed" once the user's wishlists have loaded. */
export function useRecordView(room: SaveableRoom | null) {
  const { recordView, isLoading } = useWishlists();
  const key = room ? `${room.resortId}::${room.roomTypeId}` : null;
  useEffect(() => {
    if (room && !isLoading) recordView(room);
    // Record once per room opened, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, isLoading]);
}
