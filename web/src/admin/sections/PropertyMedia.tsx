import { useEffect, useRef, useState } from 'react';
import { PiPlusBold, PiTrashBold } from 'react-icons/pi';
import { Badge, Button } from '../../components/ui/kit';
import { Photo } from '../../shared/Photo';
import * as imagesApi from '../../api/catalogImages.api';
import type { CatalogResort } from '../../api/pricing.api';
import * as videosApi from '../../api/propertyVideos.api';
import { confirmDanger, showAlert, showToast } from '../../lib/alerts';
import { resizePhoto } from '../../shared/resizePhoto';
import { prepareVideo } from '../../shared/shrinkVideo';
import { useRefreshRooms } from './AddRoomModals';
import { uploadErrorText } from './PhotosModal';

const megabytes = (bytes: number) => (bytes / 1_000_000).toFixed(bytes < 10_000_000 ? 1 : 0);

const TILE = 'relative aspect-[4/3] overflow-hidden rounded-[16px] bg-[var(--inner)]';
const GRID = 'grid grid-cols-2 gap-2 sm:grid-cols-3';

function AddTile({ label, accept, disabled, onFiles }: { label: string; accept: string; disabled: boolean; onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <li>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple
        className="hidden"
        aria-label={`Choose ${label.toLowerCase()}`}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = ''; // so the same file can be files again
          if (files.length > 0) onFiles(files);
        }}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => input.current?.click()}
        className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-[16px] border border-dashed border-[var(--muted)] text-sm font-bold text-[var(--ink)] transition-colors hover:bg-[var(--inner)] disabled:opacity-50"
      >
        <PiPlusBold aria-hidden className="h-5 w-5" />
        {label}
      </button>
    </li>
  );
}

function DeleteButton({ label, disabled, onClick }: { label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-[#fff] text-[#d93036] disabled:opacity-50">
      <PiTrashBold aria-hidden className="h-4 w-4" />
    </button>
  );
}

/** The photos and videos of a property. Each one is saved as soon as it is added or deleted. */
export function PropertyMedia({ resort, onBusy }: { resort: CatalogResort; onBusy: (busy: boolean) => void }) {
  const { images, videos = [] } = resort;
  const refresh = useRefreshRooms();
  const [status, setStatus] = useState<string | null>(null);
  const [upload, setUpload] = useState<AbortController | null>(null);
  /** What the last upload of videos saved. */
  const [saved, setSaved] = useState<string | null>(null);
  const busy = status !== null;
  useEffect(() => onBusy(busy), [busy, onBusy]);

  async function addAll(kind: 'photo' | 'video', files: File[], send: (file: File, which: string, signal: AbortSignal) => Promise<void>) {
    const problems: string[] = [];
    const abort = new AbortController();
    setUpload(abort);
    let added = 0;
    for (const [i, file] of files.entries()) {
      const which = files.length === 1 ? kind : `${kind} ${i + 1} of ${files.length}`;
      setStatus(`Uploading ${which}`);
      try {
        await send(file, which, abort.signal);
        added++;
      } catch (err) {
        if (!abort.signal.aborted) problems.push(`${file.name}: ${uploadErrorText(err)}`);
      }
      if (abort.signal.aborted) break;
    }
    await refresh();
    setUpload(null);
    setStatus(null);
    if (problems.length > 0) await showAlert('error', problems.join('\n'), `Some ${kind}s were not added`);
    else if (added > 0) void showToast('success', added === 1 ? `${kind === 'photo' ? 'Photo' : 'Video'} added` : `${added} ${kind}s added`);
  }

  const addPhotos = (files: File[]) => addAll('photo', files, async (file) => imagesApi.uploadImage(await resizePhoto(file), { resortId: resort.id }));

  async function addVideos(files: File[]) {
    setSaved(null);
    let before = 0;
    let after = 0;
    await addAll('video', files, async (file, which, signal) => {
      setStatus(`Making ${which} smaller`);
      const video = await prepareVideo(file, (percent) => setStatus(`Making ${which} smaller, ${percent}%`), signal);
      const size = `${megabytes(video.size)} MB`;
      await videosApi.uploadVideo(resort.id, video, (percent) => setStatus(percent < 100 ? `Uploading ${which} (${size}), ${percent}%` : `Uploading ${which}, finishing`), signal);
      before += file.size;
      after += video.size;
    });
    setSaved(after < before ? `Made smaller from ${megabytes(before)} MB to ${megabytes(after)} MB.` : null);
  }

  async function change(doing: string, done: string, action: () => Promise<void>) {
    setStatus(doing);
    try {
      await action();
      await refresh();
    } catch (err) {
      await showAlert('error', uploadErrorText(err));
      return;
    } finally {
      setStatus(null);
    }
    void showToast('success', done);
  }

  async function remove(kind: 'photo' | 'video', action: () => Promise<void>) {
    if (await confirmDanger(`Delete this ${kind}?`, 'This can’t be undone.', 'Delete')) await change(`Deleting ${kind}`, `${kind === 'photo' ? 'Photo' : 'Video'} deleted`, action);
  }

  return (
    <div className="space-y-4">
      <fieldset className="min-w-0">
        <legend className="mb-2 text-sm text-[var(--ink)]">Photos</legend>
        <ul className={GRID}>
          {images.map((image, i) => (
            <li key={image.id} className={TILE}>
              <Photo src={image.url} alt={`${resort.name}, photo ${i + 1}`} sizes="(min-width: 640px) 240px, 45vw" className="h-full w-full object-cover" />
              <span className="absolute bottom-2 left-2">
                {i === 0 ? (
                  <Badge tone="green">Cover</Badge>
                ) : (
                  <button type="button" disabled={busy} aria-label={`Make photo ${i + 1} the cover`} onClick={() => change('Changing the cover', 'Cover changed', () => imagesApi.makeCover(image.id))} className="min-h-9 rounded-full bg-[#fff] px-3 text-xs font-bold text-[#151515] disabled:opacity-50">
                    Make cover
                  </button>
                )}
              </span>
              <DeleteButton label={`Delete photo ${i + 1}`} disabled={busy} onClick={() => remove('photo', () => imagesApi.deleteImage(image.id))} />
            </li>
          ))}
          <AddTile label="Add photos" accept="image/jpeg,image/png,image/webp" disabled={busy} onFiles={addPhotos} />
        </ul>
        <p className="mt-2 text-xs text-[var(--muted)]">Add as many as you like. The cover shows on the property card.</p>
      </fieldset>
      <fieldset className="min-w-0">
        <legend className="mb-2 text-sm text-[var(--ink)]">Videos</legend>
        <ul className={GRID}>
          {videos.map((video, i) => (
            <li key={video.id} className={TILE}>
              <video src={video.url} controls preload="metadata" aria-label={`${resort.name}, video ${i + 1}`} className="h-full w-full bg-[#151515] object-contain" />
              <DeleteButton label={`Delete video ${i + 1}`} disabled={busy} onClick={() => remove('video', () => videosApi.deleteVideo(resort.id, video.id))} />
            </li>
          ))}
          <AddTile label="Add videos" accept="video/*" disabled={busy} onFiles={addVideos} />
        </ul>
        <p className="mt-2 text-xs text-[var(--muted)]">Add as many as you like. Each one is made smaller before it uploads, at nearly the same quality.</p>
      </fieldset>
      <div aria-live="polite">
        {status && (
          <p className="flex flex-wrap items-center gap-3 text-sm font-bold text-[var(--ink)]">
            {status}
            {upload && <Button type="button" onClick={() => upload.abort()}>Stop</Button>}
          </p>
        )}
        {!status && saved && <p className="text-sm text-[var(--ink)]">{saved}</p>}
      </div>
      <p className="text-sm text-[var(--muted)]">Photos and videos are saved as soon as you add or delete them.</p>
    </div>
  );
}
