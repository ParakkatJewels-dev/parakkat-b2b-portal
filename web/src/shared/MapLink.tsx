import { PiArrowSquareOutBold, PiMapPinFill } from 'react-icons/pi';
import type { PropertyMap } from '../types/booking';

/** Where a property is. Opens Google Maps once an admin has added the link. */
export function MapLink({ map, location }: { map?: PropertyMap; location?: string }) {
  const text = map?.label || location || (map && 'View on Google Maps');
  if (!text) return null;
  const pin = <PiMapPinFill aria-hidden className="h-4 w-4 shrink-0" />;
  if (!map) return <p className="flex items-center gap-1.5 text-base text-[var(--muted)]">{pin}{text}</p>;
  return (
    <p className="text-base text-[var(--ink)]">
      <a href={map.url} target="_blank" rel="noopener noreferrer" aria-label={`${text}, open in Google Maps`} className="inline-flex items-center gap-1.5 underline decoration-[var(--muted)] underline-offset-4 hover:decoration-[var(--ink)]">
        {pin}
        {text}
        <PiArrowSquareOutBold aria-hidden className="h-3.5 w-3.5 shrink-0" />
      </a>
    </p>
  );
}
