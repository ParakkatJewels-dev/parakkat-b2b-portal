import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { PiPlayFill, PiPlusBold, PiXBold } from 'react-icons/pi';
import { Button, Field, Input, Modal } from '../../components/ui/kit';
import * as pricingApi from '../../api/pricing.api';
import type { TierPrices } from '../../api/pricing.api';
import { confirmDanger, showAlert, showToast } from '../../lib/alerts';
import { uploadRoomVideo } from '../../api/propertyVideos.api';
import { resizePhoto } from '../../shared/resizePhoto';
import { prepareVideo } from '../../shared/shrinkVideo';
import { count } from '../../shared/stay';
import { uploadErrorText } from './PhotosModal';

export function errorText(err: unknown): string {
  const response = (err as { response?: { status?: number; data?: { message?: string } } }).response;
  // A 500 is an unexpected fault whose message is for developers (it is in the server log).
  return (response?.status === 500 ? undefined : response?.data?.message) ?? 'Something went wrong. Please try again.';
}

/** Refreshes every view that lists rooms or their prices, after a change. */
export function useRefreshRooms() {
  const queryClient = useQueryClient();
  return () => Promise.all(['admin-catalog', 'room-status', 'room-numbers', 'room-media', 'rate-card'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
}

/** Asks first, then removes something that was added in this portal. */
export function useRemove() {
  const refresh = useRefreshRooms();
  return async (name: string, remove: () => Promise<void>, effect = 'It is removed from this portal only. The Google Sheet is not changed.'): Promise<boolean> => {
    if (!(await confirmDanger(`Remove ${name}?`, effect, 'Remove'))) return false;
    try {
      await remove();
      await refresh();
    } catch (err) {
      await showAlert('error', errorText(err));
      return false;
    }
    void showToast('success', `${name} removed`);
    return true;
  };
}

/** For a message at the end of a form that is longer than the screen. */
const bringIntoView = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' });

/** A form in a pop-up. `onSave` returns what is wrong with the answers, or saves and returns nothing. */
export function FormModal({ title, action, done, wide, onSave, onClose, children }: { title: string; action: string; done: string; wide?: boolean; onSave: () => string | Promise<void>; onClose: () => void; children: ReactNode }) {
  const refresh = useRefreshRooms();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    const result = onSave();
    if (typeof result === 'string') return setError(result);
    setSaving(true);
    setError(null);
    try {
      await result;
      await refresh();
    } catch (err) {
      setError(uploadErrorText(err));
      setSaving(false);
      return;
    }
    onClose();
    void showToast('success', done);
  }

  return (
    <Modal
      title={title}
      closeOutside={false}
      wide={wide}
      onClose={() => !saving && onClose()}
      footer={
        <>
          <Button onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="primary" type="submit" form="add-form" disabled={saving}>{saving ? 'Saving...' : action}</Button>
        </>
      }
    >
      <form id="add-form" onSubmit={submit} noValidate className="space-y-4">
        {children}
        {error && <p key={error} ref={bringIntoView} role="alert" className="text-sm text-[#d93036]">{error}</p>}
      </form>
    </Modal>
  );
}

const list = (text: string) => text.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);

interface ChosenFile {
  file: File;
  /** Shows the file before it is uploaded. */
  preview: string;
  /** Made smaller, ready to upload. Kept so that another try does not have to do it again. */
  ready?: File;
}

const PICKERS = {
  photo: { label: 'Photos (optional)', add: 'Add photos', accept: 'image/jpeg,image/png,image/webp', hint: 'Added to every room entered above. The first photo is the cover.' },
  video: { label: 'Videos (optional)', add: 'Add videos', accept: 'video/*', hint: 'Added to every room entered above. Each one is made smaller first, at nearly the same quality.' },
};

/** Picks photos or videos and shows them; nothing is uploaded here. */
function FilePicker({ kind, files, disabled, onChange }: { kind: keyof typeof PICKERS; files: ChosenFile[]; disabled: boolean; onChange: (files: ChosenFile[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const { label, add, accept, hint } = PICKERS[kind];
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm text-[var(--ink)]">{label}</legend>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple
        className="hidden"
        aria-label={`Choose ${kind}s of the rooms`}
        onChange={(e) => {
          const chosen = [...(e.target.files ?? [])];
          e.target.value = ''; // so the same file can be chosen again
          onChange([...files, ...chosen.map((file) => ({ file, preview: URL.createObjectURL(file) }))]);
        }}
      />
      <ul className="grid grid-cols-3 gap-2">
        {files.map((chosen, i) => (
          <li key={chosen.preview} className="relative aspect-[4/3] overflow-hidden rounded-xl bg-[var(--inner)]">
            {kind === 'photo' ? (
              <img src={chosen.preview} alt={`Chosen photo ${i + 1}`} className="h-full w-full object-cover" />
            ) : (
              <>
                <video src={chosen.preview} muted playsInline preload="metadata" aria-label={`Chosen video ${i + 1}`} className="h-full w-full bg-[#151515] object-cover" />
                <span className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center gap-1 bg-black/60 px-2 py-1 text-xs text-white">
                  <PiPlayFill aria-hidden className="h-3 w-3 shrink-0" />
                  <span className="truncate">{chosen.file.name}</span>
                </span>
              </>
            )}
            <button
              type="button"
              aria-label={`Remove ${kind} ${i + 1}`}
              disabled={disabled}
              onClick={() => {
                URL.revokeObjectURL(chosen.preview);
                onChange(files.filter((f) => f !== chosen));
              }}
              className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-[#fff] text-[#151515] disabled:opacity-50"
            >
              <PiXBold aria-hidden className="h-3.5 w-3.5" />
            </button>
          </li>
        ))}
        <li className={files.length === 0 ? 'col-span-3' : ''}>
          <button
            type="button"
            disabled={disabled}
            onClick={() => input.current?.click()}
            className={`flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--muted)] text-sm font-bold text-[var(--ink)] transition-colors hover:bg-[var(--inner)] disabled:opacity-50 ${files.length === 0 ? 'h-24' : 'aspect-[4/3]'}`}
          >
            <PiPlusBold aria-hidden className="h-4 w-4" />
            {add}
          </button>
        </li>
      </ul>
      <p className="mt-1 text-xs text-[var(--muted)]">{hint}</p>
    </fieldset>
  );
}

/** e.g. "1 photo and 2 videos" */
const filesText = (photos: number, videos: number) => [photos > 0 && count(photos, 'photo'), videos > 0 && count(videos, 'video')].filter(Boolean).join(' and ');

export function AddRoomsModal({ roomTypeId, name, onClose }: { roomTypeId: string; name: string; onClose: () => void }) {
  const refresh = useRefreshRooms();
  const [codes, setCodes] = useState('');
  const [features, setFeatures] = useState('');
  const [photos, setPhotos] = useState<ChosenFile[]>([]);
  const [videos, setVideos] = useState<ChosenFile[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [work, setWork] = useState<AbortController | null>(null);
  /** The rooms are saved and only photos or videos are left, after an upload that failed or was stopped. */
  const [roomsSaved, setRoomsSaved] = useState(false);
  const busy = status !== null;

  const latest = useRef<ChosenFile[]>([]);
  useEffect(() => void (latest.current = [...photos, ...videos]), [photos, videos]);
  useEffect(() => () => latest.current.forEach((f) => URL.revokeObjectURL(f.preview)), []);
  useEffect(() => {
    if (!busy) return;
    // The browser asks before it closes or reloads the page.
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [busy]);

  async function save(): Promise<void> {
    const rooms = { roomTypeId, codes: list(codes) };
    const abort = new AbortController();
    const { signal } = abort;
    let saved = roomsSaved;
    let photosLeft = photos;
    let videosLeft = videos;
    const which = (kind: string, i: number, all: unknown[]) => (all.length === 1 ? kind : `${kind} ${i + 1} of ${all.length}`);
    /** Keeps the prepared file with the chosen one. */
    const prepare = async (chosen: ChosenFile, make: () => Promise<File>): Promise<ChosenFile> => {
      if (chosen.ready) return chosen;
      const ready = await make().catch((err: Error) => {
        throw signal.aborted ? err : new Error(`${chosen.file.name}: ${err.message}`);
      });
      return { ...chosen, ready };
    };
    setWork(abort);
    try {
      // Before the rooms are saved, so a file that cannot be used stops it all.
      for (const [i, photo] of photos.entries()) {
        setStatus(`Preparing ${which('photo', i, photos)}`);
        const ready = await prepare(photo, async () => new File([await resizePhoto(photo.file)], 'photo.jpg', { type: 'image/jpeg' }));
        photosLeft = photosLeft.map((p) => (p === photo ? ready : p));
        signal.throwIfAborted();
      }
      for (const [i, video] of videos.entries()) {
        const doing = `Making ${which('video', i, videos)} smaller`;
        setStatus(doing);
        const ready = await prepare(video, () => prepareVideo(video.file, (percent) => setStatus(`${doing}, ${percent}%`), signal));
        videosLeft = videosLeft.map((v) => (v === video ? ready : v));
        signal.throwIfAborted();
      }
      if (!saved) {
        setStatus('Saving the rooms');
        await pricingApi.addRooms({ ...rooms, features: list(features) });
        saved = true;
      }
      // In order, and stopping at the first that fails, so the first photo stays the cover.
      for (const [i, photo] of photosLeft.entries()) {
        signal.throwIfAborted();
        setStatus(`Uploading ${which('photo', i, photos)}`);
        await pricingApi.addRoomPhoto(photo.ready!, rooms);
        photosLeft = photosLeft.filter((p) => p !== photo);
      }
      for (const [i, video] of videosLeft.entries()) {
        signal.throwIfAborted();
        const doing = `Uploading ${which('video', i, videos)}`;
        setStatus(doing);
        await uploadRoomVideo(rooms, video.ready!, (percent) => setStatus(percent < 100 ? `${doing}, ${percent}%` : `${doing}, finishing`), signal);
        videosLeft = videosLeft.filter((v) => v !== video);
      }
    } catch (err) {
      setPhotos(photosLeft);
      setVideos(videosLeft);
      const reason = signal.aborted ? 'You stopped it.' : uploadErrorText(err);
      if (!saved) throw new Error(signal.aborted ? 'You stopped it. Nothing is saved.' : reason);
      setRoomsSaved(true);
      void refresh();
      const left = photosLeft.length + videosLeft.length;
      throw new Error(`The rooms are saved, but ${filesText(photosLeft.length, videosLeft.length)} ${left === 1 ? 'is' : 'are'} not. ${reason}`);
    } finally {
      setWork(null);
      setStatus(null);
    }
  }

  return (
    <FormModal
      title={`Add rooms to ${name}`}
      action={roomsSaved ? 'Upload again' : 'Add rooms'}
      done="Rooms added"
      onClose={onClose}
      onSave={() => (list(codes).length === 0 ? 'Enter at least one room number.' : save())}
    >
      <Field label="Room numbers" hint="For more than one room, put a comma between the numbers.">
        <Input autoFocus disabled={roomsSaved || busy} value={codes} onChange={(e) => setCodes(e.target.value)} placeholder="301, 302, 303" />
      </Field>
      <Field label="Details (optional)" hint="Saved for every room entered above. Put a comma between them.">
        <Input disabled={roomsSaved || busy} value={features} onChange={(e) => setFeatures(e.target.value)} placeholder="King-size bed, Private balcony" />
      </Field>
      <FilePicker kind="photo" files={photos} disabled={busy} onChange={setPhotos} />
      <FilePicker kind="video" files={videos} disabled={busy} onChange={setVideos} />
      <p className="text-sm text-[var(--muted)]">
        Saved in this portal only. Free or Booked shows once the same room number is in the Google Sheet.
      </p>
      {/* Stays in view while the form is scrolled. */}
      <div aria-live="polite" className="sticky bottom-0">
        {status && (
          <p className="bg-[var(--surface)] py-2 flex flex-wrap items-center gap-3 text-sm font-bold text-[var(--ink)]">
            {status}
            {work && <Button type="button" onClick={() => work.abort()}>Stop</Button>}
          </p>
        )}
      </div>
    </FormModal>
  );
}

const TIERS = ['A', 'B', 'C'] as const;
const DAYS = [['weekday', 'Weekday (Sunday to Thursday)'], ['weekend', 'Weekend (Friday and Saturday)']] as const;

/** What is typed in, by day type and tier, such as "weekdayA". */
export type PriceInputs = Record<string, string>;

/** The six prices as numbers, or what is wrong with them. */
export function readTierPrices(prices: PriceInputs): string | { weekday: TierPrices; weekend: TierPrices } {
  const filled = Object.values(prices).filter((p) => p.trim() !== '');
  if (filled.length < 6) return 'Fill in all six prices.';
  if (filled.some((p) => !/^\d+$/.test(p.trim()) || Number(p) < 1 || Number(p) > 1_000_000)) return 'Enter prices as whole numbers, such as 4200.';
  const tiers = (day: string): TierPrices => ({ A: Number(prices[`${day}A`]), B: Number(prices[`${day}B`]), C: Number(prices[`${day}C`]) });
  return { weekday: tiers('weekday'), weekend: tiers('weekend') };
}

export function TierPriceInputs({ prices, onChange }: { prices: PriceInputs; onChange: (prices: PriceInputs) => void }) {
  return DAYS.map(([day, label]) => (
    <div key={day} className="mt-3">
      <p className="mb-1.5 text-sm text-[var(--muted)]">{label}</p>
      <div className="grid grid-cols-3 gap-2">
        {TIERS.map((tier) => (
          <label key={tier} className="block">
            <span className="mb-1 block text-xs text-[var(--muted)]">Tier {tier}</span>
            <Input
              inputMode="numeric"
              aria-label={`${label}, tier ${tier}`}
              value={prices[day + tier] ?? ''}
              onChange={(e) => onChange({ ...prices, [day + tier]: e.target.value })}
            />
          </label>
        ))}
      </div>
    </div>
  ));
}

export function AddCategoryModal({ resortId, onClose }: { resortId: string; onClose: () => void }) {
  const [name, setName] = useState('');
  const [guests, setGuests] = useState('2');
  const [prices, setPrices] = useState<PriceInputs>({});

  function save(): string | Promise<void> {
    if (name.trim().length < 2) return 'Enter the category name.';
    const maxGuests = Number(guests);
    if (!Number.isInteger(maxGuests) || maxGuests < 1 || maxGuests > 20) return 'Enter the maximum guests as a number from 1 to 20.';
    if (Object.values(prices).every((p) => p.trim() === '')) return pricingApi.addRoomType({ resortId, name: name.trim(), maxGuests });
    const read = readTierPrices(prices);
    return typeof read === 'string' ? `${read} Or leave them all empty.` : pricingApi.addRoomType({ resortId, name: name.trim(), maxGuests, prices: read });
  }

  return (
    <FormModal title="Add category" action="Add category" done="Category added" onClose={onClose} onSave={save}>
      <Field label="Category name">
        <Input autoFocus maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Maximum guests">
        <Input inputMode="numeric" value={guests} onChange={(e) => setGuests(e.target.value)} />
      </Field>
      <fieldset>
        <legend className="text-sm text-[var(--ink)]">Low season price per night, in ₹ (optional)</legend>
        <TierPriceInputs prices={prices} onChange={setPrices} />
      </fieldset>
      <p className="text-sm text-[var(--muted)]">Without prices, agents do not see the category. With them, it is offered on low season dates only, until you set its other prices in Season and price management.</p>
    </FormModal>
  );
}
