import { useState } from 'react';
import { PiCaretLeftBold, PiCaretRightBold } from 'react-icons/pi';
import { Photo } from './Photo';

/** Photos, then videos, filling their container, with previous/next buttons when there is more than one. */
export function PhotoCarousel({ images, videos = [], alt, sizes }: { images: string[]; videos?: string[]; alt: string; sizes?: string }) {
  const [index, setIndex] = useState(0);
  const total = images.length + videos.length;
  const shown = Math.min(index, total - 1);
  const video = videos[shown - images.length];
  const step = (by: number) => setIndex((shown + by + total) % total);
  const arrow =
    'absolute top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-[#fff]/90 text-[#151515] transition-colors hover:bg-[#fff]';
  return (
    <>
      {video ? (
        <video key={video} src={video} controls playsInline preload="metadata" aria-label={`Video of ${alt}`} className="absolute inset-0 h-full w-full bg-[#151515] object-contain" />
      ) : (
        <Photo src={images[shown]} alt={alt} sizes={sizes} className="absolute inset-0 h-full w-full object-cover" />
      )}
      {total > 1 && (
        <>
          <button type="button" onClick={() => step(-1)} aria-label={`Previous photo or video of ${alt}`} className={`${arrow} left-2.5`}>
            <PiCaretLeftBold aria-hidden className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={() => step(1)} aria-label={`Next photo or video of ${alt}`} className={`${arrow} right-2.5`}>
            <PiCaretRightBold aria-hidden className="h-3.5 w-3.5" />
          </button>
          {/* A video has its controls at the bottom. */}
          <span className={`absolute right-2.5 ${video ? 'top-2.5' : 'bottom-2.5'} rounded-full bg-[#151515]/75 px-2 py-0.5 text-xs tabular-nums text-[#fff]`}>
            {shown + 1} / {total}
          </span>
        </>
      )}
    </>
  );
}
