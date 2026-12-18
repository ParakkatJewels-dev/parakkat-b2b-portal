import { useEffect } from 'react';
import { PiCaretLeftBold, PiCaretRightBold } from 'react-icons/pi';

/** Page numbers to show: the first, the last and those around the current one; null marks a gap. */
function pagesToShow(page: number, last: number): (number | null)[] {
  const wanted = [1, page - 1, page, page + 1, last].filter((p) => p >= 1 && p <= last);
  const sorted = [...new Set(wanted)].sort((a, b) => a - b);
  return sorted.flatMap((p, i) => {
    const missing = i === 0 ? 0 : p - sorted[i - 1] - 1;
    if (missing === 0) return [p];
    return missing === 1 ? [p - 1, p] : [null, p];
  });
}

const STEP =
  'flex h-9 min-w-9 items-center justify-center rounded-full px-2.5 text-sm tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-40';

export interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
}

/** "21–40 of 134" with page buttons. Nothing is shown when everything fits on one page. */
export function Pagination({ page, pageSize, total, onPage }: PaginationProps) {
  const last = Math.max(1, Math.ceil(total / pageSize));

  // The last page can disappear while it is open, e.g. after its only row is deleted.
  useEffect(() => {
    if (total > 0 && page > last) onPage(last);
  });

  if (last === 1) return null;
  const shown = Math.min(page, last);
  return (
    <nav aria-label="Pages" className="mt-3 flex flex-wrap items-center justify-between gap-3 px-1">
      <span className="text-sm tabular-nums text-[var(--muted)]">
        {((shown - 1) * pageSize + 1).toLocaleString('en-IN')}–{Math.min(shown * pageSize, total).toLocaleString('en-IN')} of{' '}
        {total.toLocaleString('en-IN')}
      </span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label="Previous page"
          disabled={shown === 1}
          onClick={() => onPage(shown - 1)}
          className={`${STEP} text-[var(--ink)] enabled:hover:bg-[var(--line)]`}
        >
          <PiCaretLeftBold className="h-3.5 w-3.5" />
        </button>
        {pagesToShow(shown, last).map((p, i) =>
          p === null ? (
            <span key={`gap-${i}`} className="px-1 text-sm text-[var(--muted)]">
              …
            </span>
          ) : (
            <button
              key={p}
              type="button"
              aria-label={`Page ${p}`}
              aria-current={p === shown ? 'page' : undefined}
              onClick={() => onPage(p)}
              className={`${STEP} ${
                p === shown ? 'bg-[var(--primary)] text-[var(--on-primary)]' : 'text-[var(--ink)] hover:bg-[var(--line)]'
              }`}
            >
              {p}
            </button>
          ),
        )}
        <button
          type="button"
          aria-label="Next page"
          disabled={shown === last}
          onClick={() => onPage(shown + 1)}
          className={`${STEP} text-[var(--ink)] enabled:hover:bg-[var(--line)]`}
        >
          <PiCaretRightBold className="h-3.5 w-3.5" />
        </button>
      </div>
    </nav>
  );
}
