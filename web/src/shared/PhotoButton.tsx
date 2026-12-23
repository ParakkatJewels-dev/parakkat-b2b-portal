import { useState } from 'react';
import { PiEyeDuotone, PiPlayFill } from 'react-icons/pi';
import { Photo } from './Photo';
import { PhotoViewer } from './PhotoViewer';

const NO_VIDEOS: string[] = [];

/** The first photo, small. Opens all photos and videos at full size. `cover`, a photo of the category, stands in when there are only videos. */
export function PhotoButton({ name, images, videos = NO_VIDEOS, cover, className }: { name: string; images: string[]; videos?: string[]; cover?: string; className: string }) {
  const [viewing, setViewing] = useState(false);
  const count = (n: number, what: string) => (n === 0 ? [] : [`${n} ${what}${n === 1 ? '' : 's'}`]);
  const picture = images[0] ?? cover;
  return (
    <>
      <button
        type="button"
        onClick={() => setViewing(true)}
        aria-label={`View ${[...count(images.length, 'photo'), ...count(videos.length, 'video')].join(' and ')} of ${name}`}
        className={`group relative overflow-hidden ${className}`}
      >
        {picture ? (
          <Photo src={picture} alt="" className="h-full w-full object-cover" />
        ) : (
          // The room videos open with a black title, so the still is taken after it.
          <video src={`${videos[0]}#t=5`} muted playsInline preload="metadata" className="h-full w-full object-cover" />
        )}
        {/* Shown on hover and keyboard focus; always on touch screens, which have no hover. */}
        <span className="absolute inset-0 flex items-center justify-center bg-[#151515]/45 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 [@media(hover:none)]:bg-transparent [@media(hover:none)]:opacity-100">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#fff] text-[#151515]">
            <PiEyeDuotone aria-hidden className="h-6 w-6" />
          </span>
        </span>
        {images.length === 0 && picture && <span className="absolute bottom-2 right-2 rounded-full bg-[#151515]/75 px-2 py-0.5 text-xs text-[#fff]">Category photo</span>}
        {(images.length > 0 || !picture) && images.length + videos.length > 1 && (
          <span className="absolute bottom-2 right-2 rounded-full bg-[#151515]/75 px-2 py-0.5 text-xs tabular-nums text-[#fff]">{[...count(images.length, 'photo'), ...count(videos.length, 'video')].join(' · ')}</span>
        )}
        {videos.length > 0 && (
          <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-[#151515]/75 px-2 py-0.5 text-xs text-[#fff]">
            <PiPlayFill aria-hidden className="h-3 w-3" />
            Video
          </span>
        )}
      </button>
      {viewing && (
        <PhotoViewer name={name} images={images} videos={videos} onClose={() => setViewing(false)} />
      )}
    </>
  );
}
