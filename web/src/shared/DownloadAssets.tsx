import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PiDownloadSimpleBold, PiPlayFill } from 'react-icons/pi';
import { getSharedRoom } from '../api/sharedRoom.api';
import { Button, Modal } from '../components/ui/kit';
import { Photo } from './Photo';
import { mediaText, type ShareTarget } from './sharedRoom';
import { CARD_OUTLINE_BUTTON } from './ShareRoom';
import { zip } from './zip';

const EXTENSION: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };

interface Asset {
  url: string;
  /** Without extension, e.g. "101-1". */
  name: string;
  video: boolean;
}

async function load({ url, name, video }: Asset): Promise<{ name: string; data: Blob }> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`File not loaded: ${res.status}`);
  const data = await res.blob();
  return { name: `${name}.${EXTENSION[data.type] ?? (video ? 'mp4' : 'jpg')}`, data };
}

function save({ name, data }: { name: string; data: Blob }) {
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

interface Props extends Required<ShareTarget> {
  /** The room number that the files are named after. */
  number: string;
  /** e.g. "Room 101" */
  name: string;
  /** Whether the room has photos of its own. Those of its category show other rooms, so they never get its number. */
  hasPhotos: boolean;
}

function DownloadModal({ number, name, hasPhotos, resortId, roomTypeId, room: key, onClose }: Props & { onClose: () => void }) {
  const { data: room, isError } = useQuery({
    queryKey: ['shared-room', resortId, roomTypeId, key],
    queryFn: () => getSharedRoom({ resortId, roomTypeId, room: key }),
    staleTime: 30 * 60_000, // the links last longer
  });
  // What is being downloaded: the url of one file, or 'all'.
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; wrong?: boolean } | null>(null);

  const fileName = number.replace(/[\\/:*?"<>|]/g, '-');
  const own = { images: hasPhotos ? room?.images ?? [] : [], videos: room?.videos ?? [] };
  const assets: Asset[] = [...own.images, ...own.videos].map((url, i) => ({ url, name: `${fileName}-${i + 1}`, video: i >= own.images.length }));

  async function download(what: string, get: () => Promise<{ name: string; data: Blob }>) {
    setBusy(what);
    setMessage(null);
    try {
      const file = await get();
      save(file);
      setMessage({ text: `${file.name} is in your downloads.` });
    } catch {
      setMessage({ text: 'The download did not work. Please try again.', wrong: true });
    } finally {
      setBusy(null);
    }
  }

  // One file, because browsers stop a page that starts several downloads with one click.
  const downloadAll = () => download('all', async () => ({ name: `${fileName}.zip`, data: await zip(await Promise.all(assets.map(load))) }));

  return (
    <Modal title={`Download ${name}`} onClose={onClose} closeOutside={false}>
      {isError ? (
        <p role="alert" className="pb-4 text-sm text-[var(--ink)]">The photos could not be loaded. Please try again shortly.</p>
      ) : room && assets.length === 0 ? (
        <p className="pb-4 text-sm text-[var(--ink)]">This room has no photos of its own yet.</p>
      ) : (
        <div className="pb-3">
          <p role="status" className="mb-3 text-sm text-[var(--muted)]">{room ? `${mediaText(own)}. Click one to download only that.` : 'Loading the photos...'}</p>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {room
              ? assets.map((asset) => (
                  <li key={asset.url}>
                    <button
                      type="button"
                      disabled={busy !== null}
                      aria-label={`Download ${asset.name}`}
                      onClick={() => void download(asset.url, () => load(asset))}
                      className="group block w-full rounded-2xl text-left outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-60"
                    >
                      <span className="relative block aspect-[4/3] overflow-hidden rounded-2xl bg-[var(--inner)]">
                        {asset.video ? <video src={asset.url} muted preload="metadata" className="h-full w-full object-cover" /> : <Photo src={asset.url} alt="" sizes="(min-width: 640px) 200px, 45vw" className="h-full w-full object-cover" />}
                        {asset.video && <PiPlayFill aria-hidden className="absolute inset-0 m-auto h-7 w-7 text-[#fff]" />}
                      </span>
                      <span className="flex items-center justify-between gap-2 px-1 py-2 text-sm font-bold text-[var(--ink)] group-hover:underline">
                        {busy === asset.url ? 'Downloading...' : asset.name}
                        <PiDownloadSimpleBold aria-hidden className="h-4 w-4 shrink-0" />
                      </span>
                    </button>
                  </li>
                ))
              : [0, 1, 2].map((i) => <li key={i} className="aspect-[4/3] animate-pulse rounded-2xl bg-[var(--inner)]" />)}
          </ul>
          {assets.length > 1 && (
            <Button variant="primary" disabled={busy !== null} onClick={() => void downloadAll()} className="mt-3 min-h-12 w-full justify-center font-bold">
              <PiDownloadSimpleBold aria-hidden className="h-[18px] w-[18px]" />
              {busy === 'all' ? 'Getting the files ready...' : `Download all ${assets.length}`}
            </Button>
          )}
          <p role="status" className={`mt-3 text-center text-sm empty:hidden ${message?.wrong ? 'text-[#c4262c] dark:text-[#ff9a9d]' : 'text-[var(--ink)]'}`}>{message?.text}</p>
        </div>
      )}
    </Modal>
  );
}

/** Shows the photos and videos of one room, to save one ("101-1.jpg") or all of them ("101.zip"). */
export function DownloadButton({ className = '', ...props }: Props & { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`Download assets, ${props.name}`} className={`${CARD_OUTLINE_BUTTON} ${className}`}>
        <PiDownloadSimpleBold aria-hidden className="h-[18px] w-[18px]" />
        Download assets
      </button>
      {open && <DownloadModal {...props} onClose={() => setOpen(false)} />}
    </>
  );
}
