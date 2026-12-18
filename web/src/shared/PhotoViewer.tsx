import { useLayoutEffect, useRef, useState } from 'react';
import { PiCaretLeftBold, PiCaretRightBold, PiXBold } from 'react-icons/pi';

const BUTTON = 'flex h-10 w-10 items-center justify-center rounded-full transition-colors';
const ARROW = `${BUTTON} bg-[var(--inner)] text-[var(--ink)] hover:bg-[var(--line)]`;
const CLOSE = `${BUTTON} bg-[#d93036] text-[#fff] hover:bg-[#b9262c]`;

/** One photo at a time in a plain card. Arrow keys move; Esc or a click outside closes. */
export function PhotoViewer({ images, name, onClose }: { images: string[]; name: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  // Width ÷ height of the photo, so the card takes its shape and leaves no empty bands.
  const [ratio, setRatio] = useState(3 / 2);
  const many = images.length > 1;
  const step = (by: number) => setIndex((i) => (i + by + images.length) % images.length);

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
      aria-label={`Photos of ${name}`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose(); // the backdrop, not the card
      }}
      onKeyDown={(e) => {
        if (many && e.key === 'ArrowLeft') step(-1);
        if (many && e.key === 'ArrowRight') step(1);
      }}
      className="m-auto max-h-none max-w-none overflow-hidden rounded-[20px] bg-[var(--surface)] p-0 text-[var(--ink)] shadow-2xl backdrop:bg-black/60"
    >
      <div style={{ width: `min(92vw, 860px, ${(74 * ratio).toFixed(2)}vh)` }}>
        <img
          src={images[index]}
          alt={`${name}, photo ${index + 1}`}
          onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
          style={{ aspectRatio: ratio }}
          className="block w-full bg-[var(--inner)] object-cover"
        />
        <div className="flex items-center gap-2 px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl leading-tight">{name}</h2>
            {many && (
              <p aria-live="polite" className="mt-0.5 text-base tabular-nums text-[var(--muted)]">
                {index + 1} of {images.length}
              </p>
            )}
          </div>
          {many && (
            <>
              <button type="button" onClick={() => step(-1)} aria-label="Previous photo" className={ARROW}>
                <PiCaretLeftBold aria-hidden className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => step(1)} aria-label="Next photo" className={ARROW}>
                <PiCaretRightBold aria-hidden className="h-4 w-4" />
              </button>
            </>
          )}
          <button type="button" onClick={onClose} aria-label="Close photos" className={CLOSE}>
            <PiXBold aria-hidden className="h-4 w-4" />
          </button>
        </div>
      </div>
    </dialog>
  );
}
