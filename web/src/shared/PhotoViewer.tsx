import { useLayoutEffect, useRef, useState } from 'react';
import { PiCaretLeftBold, PiCaretRightBold, PiXBold } from 'react-icons/pi';

const BUTTON = 'flex h-10 w-10 items-center justify-center rounded-full transition-colors';
const ARROW = `${BUTTON} bg-[var(--inner)] text-[var(--ink)] hover:bg-[var(--line)]`;
const CLOSE = `${BUTTON} bg-[#d93036] text-[#fff] hover:bg-[#b9262c]`;

/** One photo at a time, then the videos, in a plain card. Arrow keys move; Esc or the close button closes; a click outside does not. */
export function PhotoViewer({ images, videos, name, onClose, start = 0 }: { images: string[]; videos: string[]; name: string; onClose: () => void; start?: number }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(start);
  // Width ÷ height of the photo or video, so the card takes its shape and leaves no empty bands.
  const [ratio, setRatio] = useState(3 / 2);
  const total = images.length + videos.length;
  const many = total > 1;
  const video = videos[index - images.length];
  const step = (by: number) => setIndex((i) => (i + by + total) % total);

  // A native modal dialog keeps keyboard focus inside and gives it back when it closes. A layout
  // effect, because it has to close while it is still on the page for that to work.
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
      el.close();
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label={`${videos.length > 0 ? 'Photos and videos' : 'Photos'} of ${name}`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => {
        if (e.target instanceof HTMLVideoElement) return; // the arrows move within the video
        if (many && e.key === 'ArrowLeft') step(-1);
        if (many && e.key === 'ArrowRight') step(1);
      }}
      className="m-auto max-h-none max-w-none overflow-hidden rounded-[20px] bg-[var(--surface)] p-0 text-[var(--ink)] shadow-2xl backdrop:bg-black/60"
    >
      <div style={{ width: `min(92vw, 860px, ${(74 * ratio).toFixed(2)}vh)` }}>
        {video ? (
          <video
            key={video}
            src={video}
            controls
            autoPlay
            playsInline
            aria-label={`Video of ${name}`}
            onLoadedMetadata={(e) => setRatio(e.currentTarget.videoWidth / e.currentTarget.videoHeight)}
            style={{ aspectRatio: ratio }}
            className="block w-full bg-[#151515] object-contain"
          />
        ) : (
          <img
            src={images[index]}
            alt={`${name}, photo ${index + 1}`}
            onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
            style={{ aspectRatio: ratio }}
            className="block w-full bg-[var(--inner)] object-cover"
          />
        )}
        <div className="flex items-center gap-2 px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl leading-tight">{name}</h2>
            {many && (
              <p aria-live="polite" className="mt-0.5 text-base tabular-nums text-[var(--muted)]">
                {index + 1} of {total}
              </p>
            )}
          </div>
          {many && (
            <>
              <button type="button" onClick={() => step(-1)} aria-label={videos.length > 0 ? 'Previous photo or video' : 'Previous photo'} className={ARROW}>
                <PiCaretLeftBold aria-hidden className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => step(1)} aria-label={videos.length > 0 ? 'Next photo or video' : 'Next photo'} className={ARROW}>
                <PiCaretRightBold aria-hidden className="h-4 w-4" />
              </button>
            </>
          )}
          <button type="button" onClick={onClose} aria-label="Close" className={CLOSE}>
            <PiXBold aria-hidden className="h-4 w-4" />
          </button>
        </div>
      </div>
    </dialog>
  );
}
