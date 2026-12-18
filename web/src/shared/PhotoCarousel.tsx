import { useState } from 'react';
import { PiCaretLeftBold, PiCaretRightBold } from 'react-icons/pi';

/** Photos filling their container, with previous/next buttons when there is more than one. */
export function PhotoCarousel({ images, alt }: { images: string[]; alt: string }) {
  const [index, setIndex] = useState(0);
  const shown = Math.min(index, images.length - 1);
  const step = (by: number) => setIndex((shown + by + images.length) % images.length);
  const arrow =
    'absolute top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-[#fff]/90 text-[#151515] transition-colors hover:bg-[#fff]';
  return (
    <>
      <img src={images[shown]} alt={alt} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
      {images.length > 1 && (
        <>
          <button type="button" onClick={() => step(-1)} aria-label={`Previous photo of ${alt}`} className={`${arrow} left-2.5`}>
            <PiCaretLeftBold aria-hidden className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={() => step(1)} aria-label={`Next photo of ${alt}`} className={`${arrow} right-2.5`}>
            <PiCaretRightBold aria-hidden className="h-3.5 w-3.5" />
          </button>
          <span className="absolute bottom-2.5 right-2.5 rounded-full bg-[#151515]/75 px-2 py-0.5 text-xs tabular-nums text-[#fff]">
            {shown + 1} / {images.length}
          </span>
        </>
      )}
    </>
  );
}
