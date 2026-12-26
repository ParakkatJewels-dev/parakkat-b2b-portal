'use client';

import { useState } from 'react';
import { HiPencil } from 'react-icons/hi2';
import { PiArrowLeftBold, PiBedDuotone, PiDoorDuotone, PiHeartDuotone, PiKeyDuotone, PiTrashBold } from 'react-icons/pi';
import { AppShell } from '../components/layout/AppShell';
import { confirmDanger } from '../lib/alerts';
import { Link } from '../lib/router';
import type { Wishlist, WishlistItem } from '../api/wishlist.api';
import { HeartButton, openCreateWishlist, useWishlists } from '../shared/Wishlist';
import { Photo } from '../shared/Photo';
import { count, roomName } from '../shared/stay';

/** Four photos in a 2×2 grid when the list has them, otherwise its newest photo. */
function Cover({ list }: { list: Wishlist }) {
  const images = list.items.map((i) => i.image).filter((i): i is string => !!i);
  if (images.length >= 4) {
    return (
      <div className="grid aspect-square grid-cols-2 grid-rows-2 gap-0.5 overflow-hidden rounded-[20px] bg-[var(--surface)]">
        {images.slice(0, 4).map((src, n) => <Photo key={`${src}-${n}`} src={src} alt="" sizes="25vw" className="h-full w-full object-cover" />)}
      </div>
    );
  }
  return (
    <div className="flex aspect-square items-center justify-center overflow-hidden rounded-[20px] bg-[var(--line)] text-[var(--muted)]">
      {images[0] ? <Photo src={images[0]} alt="" sizes="50vw" className="h-full w-full object-cover" /> : <PiHeartDuotone aria-hidden className="h-10 w-10" />}
    </div>
  );
}

const RECENT = 'recent';

/** "Today", "Yesterday" or the date of the last view. */
function whenViewed(iso: string | undefined): string {
  if (!iso) return '';
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day(new Date()) - day(new Date(iso))) / 86_400_000);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function ListView({ list, onBack, fixed }: { list: Wishlist; onBack: () => void; /** Recently viewed: no renaming. */ fixed?: boolean }) {
  const { update } = useWishlists();
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(list.name);
  const saveName = () => {
    const n = name.trim();
    if (n && n !== list.name) update((all) => all.map((l) => (l.id === list.id ? { ...l, name: n } : l)));
    setRenaming(false);
  };
  const categories = list.items.filter((i) => !i.roomKey);
  const rooms = list.items.filter((i) => i.roomKey);
  const linkOf = (item: WishlistItem) => `/properties?property=${encodeURIComponent(item.resortId)}&room=${encodeURIComponent(item.roomTypeId)}${item.roomKey ? `&no=${encodeURIComponent(item.roomKey)}` : ''}`;
  return (
    <>
      <div className="mb-6 flex items-start gap-2">
        <button type="button" onClick={onBack} aria-label="Back to wishlists" className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--ink)] hover:bg-[var(--inner)]">
          <PiArrowLeftBold aria-hidden className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1 pt-1">
          {renaming ? (
            <form onSubmit={(e) => { e.preventDefault(); saveName(); }}>
              <input autoFocus value={name} maxLength={50} onChange={(e) => setName(e.target.value)} onBlur={saveName} aria-label="Wishlist name" className="h-11 w-full rounded-xl border border-[var(--muted)] bg-transparent px-3 text-lg font-bold text-[var(--ink)] outline-none focus:border-[var(--ink)]" />
            </form>
          ) : (
            <h1 className="truncate !leading-tight text-[var(--ink)]">{list.name}</h1>
          )}
          {list.items.length > 0 && (
            <p className="mt-0.5 text-sm text-[var(--muted)]">
              {[categories.length > 0 && count(categories.length, 'category', 'categories'), rooms.length > 0 && count(rooms.length, 'room')].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
        {!fixed && !renaming && (
          <button type="button" onClick={() => setRenaming(true)} aria-label="Rename wishlist" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--inner)] text-[var(--ink)]">
            <HiPencil aria-hidden className="h-4 w-4" />
          </button>
        )}
      </div>
      {list.items.length === 0 ? (
        <div className="flex flex-col items-center py-16 text-center">
          <PiHeartDuotone aria-hidden className="h-14 w-14 text-[var(--muted)]" />
          <p className="mt-4 text-lg font-bold text-[var(--ink)]">Nothing saved yet</p>
          <p className="mt-1 text-sm text-[var(--muted)]">Tap the heart on a room or category to save it here.</p>
          <Link to="/book" className="mt-5 inline-flex h-11 items-center rounded-full bg-[var(--primary)] px-6 text-sm font-bold text-[var(--on-primary)]">Find rooms</Link>
        </div>
      ) : (
        <div className="space-y-8">
          {categories.length > 0 && (
            <section aria-label="Categories">
              <h2 className="mb-3 flex items-baseline gap-2 text-lg font-bold text-[var(--ink)]">Categories <span className="text-sm font-normal text-[var(--muted)]">{categories.length}</span></h2>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
                {categories.map((item) => (
                  <li key={`${item.resortId}-${item.roomTypeId}`} className="relative">
                    <Link to={linkOf(item)} className="flex h-full flex-col overflow-hidden rounded-[20px] bg-[var(--surface)] text-[var(--ink)] shadow-[0_2px_10px_rgba(0,0,0,0.05)] transition-shadow hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)]">
                      <div className="flex aspect-[4/3] items-center justify-center overflow-hidden bg-[var(--line)] text-[var(--muted)]">
                        {item.image ? <Photo src={item.image} alt="" sizes="45vw" className="h-full w-full object-cover" /> : <PiBedDuotone aria-hidden className="h-8 w-8" />}
                      </div>
                      <div className="flex-1 px-3 pb-3 pt-2.5">
                        <p className="line-clamp-2 text-sm font-bold leading-snug">{item.name}</p>
                        <p className="mt-1 truncate text-xs text-[var(--muted)]">{item.resortName}</p>
                      </div>
                    </Link>
                    <HeartButton room={item} className="absolute right-1.5 top-1.5" />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {rooms.length > 0 && (
            <section aria-label="Rooms">
              <h2 className="mb-3 flex items-baseline gap-2 text-lg font-bold text-[var(--ink)]">Rooms <span className="text-sm font-normal text-[var(--muted)]">{rooms.length}</span></h2>
              <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {rooms.map((item) => (
                  <li key={`${item.resortId}-${item.roomTypeId}-${item.roomKey}`} className="relative">
                    <Link to={linkOf(item)} className="flex items-center gap-3 rounded-[20px] bg-[var(--surface)] p-2.5 pr-12 text-[var(--ink)] transition-colors hover:bg-[var(--inner)]">
                      <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-[14px] bg-[var(--line)] text-[var(--muted)]">
                        {item.image ? <Photo src={item.image} alt="" sizes="80px" className="h-full w-full object-cover" /> : <PiDoorDuotone aria-hidden className="h-7 w-7" />}
                      </div>
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 text-base font-bold tabular-nums"><PiKeyDuotone aria-hidden className="h-4 w-4 shrink-0" />{roomName(item.roomNumber ?? '')}</p>
                        <p className="mt-0.5 truncate text-sm">{item.name}</p>
                        <p className="truncate text-xs text-[var(--muted)]">{item.resortName}</p>
                      </div>
                    </Link>
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/25"><HeartButton room={item} /></span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </>
  );
}

export function WishlistsPage() {
  const { lists, recent, isLoading, isError, update } = useWishlists();
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const recentList: Wishlist = { id: RECENT, name: 'Recently viewed', createdAt: recent[0]?.savedAt ?? '', items: recent };
  const open = openId === RECENT ? recentList : lists.find((l) => l.id === openId);

  const remove = async (list: Wishlist) => {
    if (!(await confirmDanger('Delete this wishlist?', `"${list.name}" and the ${list.items.length} rooms saved in it will be removed.`, 'Delete'))) return;
    update((all) => all.filter((l) => l.id !== list.id));
  };

  return (
    <AppShell>
      {open ? (
        <ListView list={open} fixed={open.id === RECENT} onBack={() => setOpenId(null)} />
      ) : (
        <>
          <div className="mb-5 flex items-center justify-between gap-3">
            <h1 className="!leading-tight text-[var(--ink)]">Wishlists</h1>
            <div className="flex gap-2">
              {lists.length > 0 && (
                <button type="button" onClick={() => setEditing((e) => !e)} className="h-11 rounded-full bg-[var(--inner)] px-5 text-sm font-bold text-[var(--ink)]">
                  {editing ? 'Done' : 'Edit'}
                </button>
              )}
              {!editing && (
                <button type="button" onClick={openCreateWishlist} className="h-11 rounded-full bg-[var(--primary)] px-5 text-sm font-bold text-[var(--on-primary)]">New</button>
              )}
            </div>
          </div>

          {isLoading ? (
            <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-4">
              {[0, 1].map((n) => <li key={n} className="aspect-square animate-pulse rounded-[20px] bg-[var(--line)]" />)}
            </ul>
          ) : isError ? (
            <p className="py-10 text-center text-sm text-[var(--muted)]">Wishlists could not be loaded. Please refresh the page.</p>
          ) : lists.length === 0 && recent.length === 0 ? (
            <div className="flex flex-col items-center py-16 text-center">
              <PiHeartDuotone aria-hidden className="h-14 w-14 text-[var(--muted)]" />
              <p className="mt-4 text-lg font-bold text-[var(--ink)]">Create your first wishlist</p>
              <p className="mt-1 max-w-xs text-sm text-[var(--muted)]">Tap the heart on any room in Search &amp; Book to save it for your guests.</p>
              <Link to="/book" className="mt-5 inline-flex h-11 items-center rounded-full bg-[var(--primary)] px-6 text-sm font-bold text-[var(--on-primary)]">Find rooms</Link>
            </div>
          ) : (
            <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {recent.length > 0 && (
                <li>
                  <button type="button" onClick={() => !editing && setOpenId(RECENT)} className={`block h-full w-full rounded-[22px] bg-[var(--surface)] p-2 text-left text-[var(--ink)] shadow-[0_1px_2px_rgba(0,0,0,0.05),0_4px_16px_rgba(0,0,0,0.06)] transition-shadow hover:shadow-[0_8px_24px_rgba(0,0,0,0.1)] ${editing ? 'opacity-50' : ''}`}>
                    <Cover list={recentList} />
                    <p className="mt-2.5 truncate px-1.5 font-bold">Recently viewed</p>
                    <p className="px-1.5 pb-1 text-sm text-[var(--muted)]">{whenViewed(recent[0]?.savedAt)}</p>
                  </button>
                </li>
              )}
              {lists.map((list) => (
                <li key={list.id} className="relative">
                  <button type="button" onClick={() => !editing && setOpenId(list.id)} className="block h-full w-full rounded-[22px] bg-[var(--surface)] p-2 text-left text-[var(--ink)] shadow-[0_1px_2px_rgba(0,0,0,0.05),0_4px_16px_rgba(0,0,0,0.06)] transition-shadow hover:shadow-[0_8px_24px_rgba(0,0,0,0.1)]">
                    <Cover list={list} />
                    <p className="mt-2.5 truncate px-1.5 font-bold">{list.name}</p>
                    <p className="px-1.5 pb-1 text-sm text-[var(--muted)]">{list.items.length} saved</p>
                  </button>
                  {editing && (
                    <button type="button" onClick={() => void remove(list)} aria-label={`Delete ${list.name}`} className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-[#e5484d] text-white shadow-[0_2px_8px_rgba(0,0,0,0.2)] transition-colors hover:bg-[#d13438]">
                      <PiTrashBold aria-hidden className="h-[18px] w-[18px]" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </AppShell>
  );
}
