import { PiFanDuotone, PiPawPrintDuotone, PiSnowflakeDuotone, PiSunHorizonDuotone } from 'react-icons/pi';

/** The room number alone. The sheet's "116 AC" is shown as the badge instead. */
export const withoutAcNote = (code: string) => code.replace(/ (Non-)?AC$/, '');

/** Says whether a room has AC. Shows nothing for a room where this is not known. */
function AcBadge({ ac, className = '' }: { ac?: boolean; className?: string }) {
  if (ac === undefined) return null;
  const Icon = ac ? PiSnowflakeDuotone : PiFanDuotone;
  return (
    <span className={`inline-flex w-fit shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-sm font-bold ${ac ? 'bg-[#d8ecff] text-[#0b4a82]' : 'bg-[#ece7df] text-[#54483a]'} ${className}`}>
      <Icon aria-hidden className="h-4 w-4 shrink-0" />
      {ac ? 'AC' : 'Non-AC'}
    </span>
  );
}

/** The tags of a room: AC or Non-AC, and that pets are allowed. Nothing about pets otherwise. */
export function RoomTags({ ac, pets, onSetAc }: { ac?: boolean; pets?: boolean; /** For an admin: offered while it is not known whether the room has AC. */ onSetAc?: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {ac === undefined && onSetAc ? (
        <button type="button" onClick={onSetAc} className="min-h-8 whitespace-nowrap rounded-full border border-dashed border-[var(--muted)] px-3 text-sm font-bold text-[var(--ink)] transition-colors hover:bg-[var(--inner)]">
          Set AC / Non-AC
        </button>
      ) : (
        <AcBadge ac={ac} />
      )}
      {pets && (
        <span className="inline-flex w-fit shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#dcf3e1] px-3 py-1 text-sm font-bold text-[#155a2b]">
          <PiPawPrintDuotone aria-hidden className="h-4 w-4 shrink-0" />
          Pets allowed
        </span>
      )}
    </div>
  );
}

/** The view from a room. Nothing when it is not known. */
export function RoomView({ view }: { view?: string }) {
  if (!view) return null;
  return (
    <p className="mt-1 flex items-center gap-2 text-sm text-[var(--muted)]">
      <PiSunHorizonDuotone aria-hidden className="h-[18px] w-[18px] shrink-0" />
      {view}
    </p>
  );
}
