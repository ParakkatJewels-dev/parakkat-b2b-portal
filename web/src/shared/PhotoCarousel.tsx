import { useRef, useState } from 'react';
import { Photo } from './Photo';
import { PhotoViewer } from './PhotoViewer';

/**
 * Photos, then videos, filling their container. They sit side by side in a row that
 * slides with the finger and snaps to one photo; the dots at the bottom show where
 * you are and jump to a photo when tapped.
 */
export function PhotoCarousel({ images, videos = [], alt, sizes, viewable = true }: { images: string[]; videos?: string[]; alt: string; sizes?: string; /** Tapping a photo opens all of them full size. */ viewable?: boolean }) {
  const track = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(0);
  // The photo opened full size, by its place in the row.
  const [viewing, setViewing] = useState<number | null>(null);
  const slides = [...images.map((src) => ({ kind: 'photo' as const, src })), ...videos.map((src) => ({ kind: 'video' as const, src }))];
  const total = slides.length;
  const onVideo = slides[shown]?.kind === 'video';

  const onScroll = () => {
    const el = track.current;
    if (!el || el.clientWidth === 0) return;
    setShown(Math.min(total - 1, Math.max(0, Math.round(el.scrollLeft / el.clientWidth))));
  };
  const goTo = (i: number) => {
    const el = track.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  };

  return (
    <div className="absolute inset-0">
      <div
        ref={track}
        onScroll={onScroll}
        className="flex h-full w-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((s, i) => (
          <div key={`${s.kind}-${s.src}-${i}`} className="relative h-full w-full shrink-0 snap-center snap-always">
            {s.kind === 'video' ? (
              <video src={s.src} controls playsInline preload="metadata" aria-label={`Video of ${alt}`} className="absolute inset-0 h-full w-full bg-[#151515] object-contain" />
            ) : (
              // Only the photos next to the one on screen are loaded straight away.
              Math.abs(i - shown) <= 1 ? (
                viewable ? (
                  <button type="button" onClick={() => setViewing(i)} aria-label={`View all photos of ${alt}`} className="absolute inset-0 cursor-zoom-in">
                    <Photo src={s.src} alt={i === shown ? alt : ''} sizes={sizes} className="absolute inset-0 h-full w-full object-cover" />
                  </button>
                ) : (
                  <Photo src={s.src} alt={i === shown ? alt : ''} sizes={sizes} className="absolute inset-0 h-full w-full object-cover" />
                )
              ) : (
                <div className="absolute inset-0 bg-[var(--line)]" />
              )
            )}
          </div>
        ))}
      </div>
      {total > 1 && (
        // A video has its controls at the bottom, so the dots move to the top then.
        <div className={`pointer-events-none absolute inset-x-0 ${onVideo ? 'top-2.5' : 'bottom-2.5'} flex justify-center`}>
          <div className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-[#151515]/35 px-2 py-1.5">
            {slides.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => goTo(i)}
                aria-label={`Show photo ${i + 1} of ${total} of ${alt}`}
                aria-current={i === shown}
                className={`h-1.5 rounded-full transition-[width,background-color] ${i === shown ? 'w-4 bg-[#fff]' : 'w-1.5 bg-[#fff]/60'}`}
              />
            ))}
          </div>
        </div>
      )}
      {viewing !== null && <PhotoViewer images={images} videos={videos} name={alt} start={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}
