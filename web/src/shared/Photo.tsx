'use client';

import { useCallback, useState } from 'react';

const WIDTHS = [480, 960, 1600];
/** A photo in a grid of one to four cards. */
export const CARD_SIZES = '(min-width: 1700px) 22vw, (min-width: 1280px) 28vw, (min-width: 640px) 45vw, 95vw';

/** The name a catalogue photo is stored under. Other pictures have none. Matches the server's smallPhotos.service.ts. */
const storedName = (url: string) => url.match(/\/object\/sign\/[^/]+\/(catalog\/(?:rooms\/|room-uploads\/)?[\w-]+\.(?:jpg|jpeg|png|webp))\?/)?.[1];
const smallUrl = (name: string, width: number) => `/api/catalog/photos/${width}/${name}`;

interface Props {
  src: string;
  alt: string;
  /** How wide it is shown, as in the `sizes` of an <img>. */
  sizes?: string;
  className?: string;
  /** In view as soon as the page opens, so it is not left until scrolled to. */
  eager?: boolean;
}

/**
 * A photo in the size it is shown at, with a pulsing block until it is there. The link to the original
 * changes every hour; that of a small copy never does, so a browser downloads each one once.
 */
export function Photo(props: Props) {
  return <Picture key={storedName(props.src) ?? props.src} {...props} />;
}

function Picture({ src, alt, sizes = CARD_SIZES, className = '', eager }: Props) {
  const name = storedName(src);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(0);
  // One the browser already has can finish before React listens for it.
  const check = useCallback((img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth > 0) setLoaded(true);
  }, []);
  // The original stands in for a small copy that cannot be made.
  const small = name && failed === 0;
  const missing = failed > (name ? 1 : 0);
  return (
    <img
      ref={check}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      sizes={small ? sizes : undefined}
      srcSet={small ? WIDTHS.map((w) => `${smallUrl(name, w)} ${w}w`).join(', ') : undefined}
      src={small ? smallUrl(name, 960) : src}
      onLoad={() => setLoaded(true)}
      onError={() => setFailed((n) => n + 1)}
      data-loading={(!loaded && !missing) || undefined}
      className={`${className} ${missing ? 'invisible' : loaded ? '' : 'animate-pulse bg-black/[0.08] dark:bg-white/[0.09]'}`}
    />
  );
}
