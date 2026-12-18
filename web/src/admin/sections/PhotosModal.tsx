import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { PiImagesDuotone, PiPlusBold } from 'react-icons/pi';
import { Badge, Button, Modal } from '../../components/ui/kit';
import * as imagesApi from '../../api/catalogImages.api';
import type { CatalogImage } from '../../api/catalogImages.api';
import { resizePhoto } from '../../shared/resizePhoto';
import { confirmDanger, showAlert, showToast } from '../../lib/alerts';

const MAX_PHOTOS = 12; // matches the server's MAX_IMAGES

function errorText(err: unknown): string {
  const response = (err as { response?: { status?: number; data?: { message?: string } } }).response;
  // A 500 is an unexpected fault whose message is for developers (it is in the server log).
  const fromServer = response?.status === 500 ? undefined : response?.data?.message;
  return fromServer ?? (err instanceof Error && !('isAxiosError' in err) ? err.message : 'Something went wrong. Please try again.');
}

/** Add, reorder (choose the cover) and delete the photos of a property or room type. */
export function PhotosModal({
  name,
  target,
  images,
  onClose,
}: {
  name: string;
  target: { resortId: string; roomTypeId?: string };
  images: CatalogImage[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<string | null>(null);
  const busy = status !== null;
  const room = MAX_PHOTOS - images.length;

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-catalog'] }),
      queryClient.invalidateQueries({ queryKey: ['browse-rooms'] }),
    ]);

  async function addFiles(files: File[]) {
    const problems: string[] = [];
    if (files.length > room) problems.push(`Only ${room} more photo${room === 1 ? '' : 's'} can be added, so the rest were skipped.`);
    const chosen = files.slice(0, room);
    for (const [i, file] of chosen.entries()) {
      setStatus(chosen.length === 1 ? 'Uploading photo…' : `Uploading photo ${i + 1} of ${chosen.length}…`);
      try {
        await imagesApi.uploadImage(await resizePhoto(file), target);
      } catch (err) {
        problems.push(`${file.name}: ${errorText(err)}`);
      }
    }
    await refresh();
    setStatus(null);
    if (problems.length > 0) await showAlert('error', problems.join('\n'), 'Some photos were not added');
    else await showToast('success', chosen.length === 1 ? 'Photo added' : `${chosen.length} photos added`);
  }

  async function change(message: string, doneMessage: string, action: () => Promise<void>) {
    setStatus(message);
    try {
      await action();
      await refresh();
      setStatus(null);
    } catch (err) {
      setStatus(null);
      await showAlert('error', errorText(err));
      return;
    }
    await showToast('success', doneMessage);
  }

  return (
    <Modal
      wide
      title={`Photos of ${name}`}
      onClose={() => !busy && onClose()}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Close</Button>
          <Button variant="primary" disabled={busy || room <= 0} onClick={() => fileInput.current?.click()}>
            <PiPlusBold aria-hidden className="h-3.5 w-3.5" />
            Add photos
          </Button>
        </>
      }
    >
      <input
        ref={fileInput}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="hidden"
        aria-label={`Choose photos of ${name}`}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = ''; // so the same file can be chosen again
          if (files.length > 0) void addFiles(files);
        }}
      />
      <p className="text-sm text-[var(--muted)]">
        Shown to agencies and agents in this portal only. Nothing is sent to Hotsoft. Up to {MAX_PHOTOS} photos, JPG, PNG or WebP.
      </p>
      <div aria-live="polite">{status && <p className="mt-3 text-sm text-[var(--ink)]">{status}</p>}</div>
      {images.length === 0 ? (
        <div className="mt-4 flex flex-col items-center gap-2 rounded-[18px] bg-[var(--inner)] px-6 py-12 text-sm text-[var(--muted)]">
          <PiImagesDuotone aria-hidden className="h-8 w-8" />
          No photos yet. Use Add photos to upload some.
        </div>
      ) : (
        <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {images.map((image, i) => (
            <li key={image.id} className="overflow-hidden rounded-[18px] bg-[var(--inner)]">
              <div className="relative aspect-[3/2]">
                <img loading="lazy" src={image.url} alt={`${name}, photo ${i + 1}`} className="h-full w-full object-cover" />
                {i === 0 && <span className="absolute left-2.5 top-2.5"><Badge tone="green">Cover</Badge></span>}
              </div>
              <div className="flex flex-wrap justify-end gap-2 p-2.5">
                {i > 0 && (
                  <Button disabled={busy} aria-label={`Make photo ${i + 1} the cover`} onClick={() => change('Changing the cover…', 'Cover changed', () => imagesApi.makeCover(image.id))}>
                    Make cover
                  </Button>
                )}
                <Button
                  variant="danger"
                  disabled={busy}
                  aria-label={`Delete photo ${i + 1}`}
                  onClick={async () => {
                    if (await confirmDanger('Delete this photo?', 'This can’t be undone.', 'Delete')) void change('Deleting photo…', 'Photo deleted', () => imagesApi.deleteImage(image.id));
                  }}
                >
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
