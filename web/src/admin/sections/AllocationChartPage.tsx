import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { PiMagnifyingGlassMinusBold, PiMagnifyingGlassPlusBold } from 'react-icons/pi';
import { useQuery } from '@tanstack/react-query';
import { AppShell } from '../../components/layout/AppShell';
import { PageHeader } from '../../components/ui/kit';
import { SheetSkeleton } from '../../components/ui/PageSkeletons';
import * as pricingApi from '../../api/pricing.api';
import type { AllocationChart, ChartCell, ChartStyle } from '../../api/pricing.api';

// The chart keeps Google Sheets' own colours in dark mode too: there the colours carry the meaning.
const GRID = '#e1e1e1';
const HEAD = 'border-b border-r border-[#c0c0c0] bg-[#f8f9fa] text-center font-normal text-[#575a5a]';
const NUMBER_WIDTH = 46;
const PADDING = 3;

function cellStyle(s: ChartStyle): CSSProperties {
  const line = `1px solid ${s.fill ?? GRID}`; // a fill hides the grid lines
  return {
    backgroundColor: s.fill ?? '#ffffff',
    color: s.color ?? '#000000',
    fontFamily: s.font ? `${s.font}, Arial, sans-serif` : undefined,
    fontSize: s.size ? `${(s.size * 4) / 3}px` : undefined,
    fontWeight: s.bold ? 700 : undefined,
    fontStyle: s.italic ? 'italic' : undefined,
    textDecoration: [s.strike && 'line-through', s.underline && 'underline'].filter(Boolean).join(' ') || undefined,
    textAlign: s.align,
    verticalAlign: s.valign ?? 'bottom',
    borderTop: s.borders?.top,
    borderLeft: s.borders?.left,
    borderRight: s.borders?.right ?? line,
    borderBottom: s.borders?.bottom ?? line,
  };
}

const sum = (sizes: number[]) => sizes.reduce((a, b) => a + b, 0);

/** Text that is too long runs on over the empty cells beside it, as in Google Sheets. Returns the room on each side. */
function overflow(cells: ChartCell[], at: number, span: number, widths: number[], align: ChartStyle['align']): [left: number, right: number] {
  let left = 0;
  let right = 0;
  if (align) for (let i = at - 1; i >= 0 && cells[i]?.[0] === ''; i--) left += widths[i];
  if (align !== 'right') for (let i = at + span; i < cells.length && cells[i]?.[0] === ''; i++) right += widths[i];
  return align === 'center' ? [Math.min(left, right), Math.min(left, right)] : [left, right];
}

const Sheet = memo(function Sheet({ chart }: { chart: AllocationChart }) {
  const widths = chart.columns.map((c) => c.width);
  const looks = chart.styles.map(cellStyle);
  const todayRef = useRef<HTMLTableCellElement>(null);
  const lastFrozenRef = useRef<HTMLTableCellElement>(null);
  // Opens with today next to the frozen columns. Once only, so a refresh does not move the chart under the reader.
  useLayoutEffect(() => {
    const scroller = todayRef.current?.closest('[role=region]');
    if (!scroller) return;
    // Measured on screen, so it is right at any zoom.
    const frozen = lastFrozenRef.current;
    const edge = frozen ? frozen.getBoundingClientRect().right : scroller.getBoundingClientRect().left;
    scroller.scrollLeft += todayRef.current!.getBoundingClientRect().left - edge;
  }, []);
  // The frozen columns stay in view on every screen, as in Google Sheets; zoom out on a phone to see more.
  const frozen = (i: number) => {
    if (i >= chart.frozenColumns) return undefined;
    const last = i === chart.frozenColumns - 1;
    return {
      className: 'sticky left-[var(--left)]',
      style: { '--left': `${NUMBER_WIDTH + sum(widths.slice(0, i))}px`, ...(last && { borderRight: '3px solid #c0c0c0' }) } as CSSProperties,
    };
  };
  return (
    <table className="sheet-table table-fixed border-separate border-spacing-0 bg-[#ffffff]" style={{ width: NUMBER_WIDTH + sum(widths), fontFamily: 'Arial, sans-serif', fontSize: '13.33px', lineHeight: 1.2 }}>
      <colgroup>
        <col style={{ width: NUMBER_WIDTH }} />
        {chart.columns.map((c) => <col key={c.name} style={{ width: c.width }} />)}
      </colgroup>
      <thead>
        <tr style={{ height: 24 }}>
          <td className={`${HEAD} sticky left-0 top-0 z-30`} />
          {chart.columns.map((c, i) => {
            const f = frozen(i);
            return <th key={c.name} ref={c.name === chart.todayColumn ? todayRef : i === chart.frozenColumns - 1 ? lastFrozenRef : undefined} scope="col" className={`${HEAD} sticky top-0 ${f ? `z-30 ${f.className}` : 'z-20'}`} style={f?.style}>{c.name}</th>;
          })}
        </tr>
      </thead>
      <tbody>
        {chart.rows.map((row, r) => (
          <tr key={row.number} style={{ height: row.height }}>
            <th scope="row" className={`${HEAD} sticky left-0 z-20`}>{row.number}</th>
            {row.cells.map((cell, i) => {
              if (!cell) return null;
              const [text, style, columns = 1, rows = 1] = cell;
              const look = chart.styles[style];
              const f = frozen(i);
              const props = {
                colSpan: columns,
                rowSpan: rows,
                className: `p-0 ${f ? `z-10 ${f.className}` : ''}`,
                style: f ? { ...looks[style], ...f.style } : looks[style],
              };
              if (!text.trim()) return <td key={i} {...props} />;
              const [left, right] = look.wrap || columns > 1 ? [0, 0] : overflow(row.cells, i, columns, widths, look.align);
              const width = sum(widths.slice(i, i + columns));
              return (
                <td key={i} {...props}>
                  <div
                    style={{
                      width: width + left + right - 1,
                      marginLeft: -left,
                      padding: `0 ${PADDING}px`,
                      maxHeight: sum(chart.rows.slice(r, r + rows).map((x) => x.height)) - 1,
                      overflow: 'hidden',
                      whiteSpace: look.wrap ? 'pre-wrap' : 'pre',
                      overflowWrap: look.wrap ? 'anywhere' : undefined,
                    }}
                  >
                    {text}
                  </div>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
});

const ZOOMS = [0.5, 0.75, 0.9, 1, 1.25, 1.5, 2];
const MIN_ZOOM = 0.4;
const MAX_ZOOM = 2;
const ZOOM_KEY = 'allocation-chart-zoom';
const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(z * 100) / 100));

/**
 * Zoom like Google Sheets: the zoom buttons and list, a two-finger pinch on a phone or tablet,
 * and Ctrl + mouse wheel (or a trackpad pinch) on a computer. The point under the fingers or the
 * mouse stays where it is while the sheet grows or shrinks.
 */
function startZoom(): number {
  if (typeof window === 'undefined') return 1;
  const saved = Number(localStorage.getItem(ZOOM_KEY));
  return saved > 0 ? clampZoom(saved) : window.innerWidth < 640 ? 0.75 : 1;
}

function useSheetZoom(scroller: React.RefObject<HTMLDivElement | null>, sheetKey: string | undefined) {
  const [zoom, setZoomState] = useState(startZoom);
  const zoomRef = useRef(zoom);

  const setZoom = useCallback(
    (next: number, focus?: { x: number; y: number }) => {
      const el = scroller.current;
      const before = zoomRef.current;
      const after = clampZoom(next);
      if (after === before) return;
      const fx = focus?.x ?? (el ? el.clientWidth / 2 : 0);
      const fy = focus?.y ?? (el ? el.clientHeight / 2 : 0);
      const left = el ? (el.scrollLeft + fx) * (after / before) - fx : 0;
      const top = el ? (el.scrollTop + fy) * (after / before) - fy : 0;
      zoomRef.current = after;
      setZoomState(after);
      localStorage.setItem(ZOOM_KEY, String(after));
      requestAnimationFrame(() => {
        if (!el) return;
        el.scrollLeft = left;
        el.scrollTop = top;
      });
    },
    [scroller],
  );

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const point = (x: number, y: number) => {
      const box = el.getBoundingClientRect();
      return { x: x - box.left, y: y - box.top };
    };
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom(zoomRef.current * Math.exp(-e.deltaY / 300), point(e.clientX, e.clientY));
    };
    let pinch: { distance: number; zoom: number } | null = null;
    const distance = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) pinch = { distance: distance(e.touches), zoom: zoomRef.current };
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const mid = point((e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2);
      setZoom(pinch.zoom * (distance(e.touches) / pinch.distance), mid);
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) pinch = null;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd);
    el.addEventListener('touchcancel', onTouchEnd);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [scroller, setZoom, sheetKey]);

  return { zoom, setZoom };
}

/** Admin: the reservation team's Google Sheet as it looks there, read again every minute. It cannot be changed here. */
export function AllocationChartPage() {
  const [picked, setPicked] = useState<string>();
  const chartQ = useQuery({
    queryKey: ['allocation-chart', picked],
    queryFn: () => pricingApi.getAllocationChart(picked),
    refetchInterval: 60_000,
    retry: false,
  });
  const [tabs, setTabs] = useState<string[]>([]);
  // After a failed refresh the earlier chart is hidden: rooms may have been booked since.
  const chart = chartQ.isError ? undefined : chartQ.data;
  if (chart && chart.tabs !== tabs) setTabs(chart.tabs); // the tabs stay while another one loads
  const active = picked ?? chart?.tab;
  const scrollerRef = useRef<HTMLDivElement>(null);
  const { zoom, setZoom } = useSheetZoom(scrollerRef, active);
  const zoomButton = 'flex h-8 w-8 items-center justify-center rounded-md text-[#444746] hover:bg-[#e8eaed] disabled:opacity-40';

  return (
    <AppShell>
      <PageHeader
        title="Allocation Chart"
        subtitle={chart ? `Last sync ${new Date(chart.readAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'From the reservation team’s Google Sheet'}
      />
      <div className="flex h-[calc(100dvh-250px)] min-h-[420px] flex-col overflow-hidden rounded-2xl border border-[#c0c0c0] bg-[#ffffff] lg:h-[calc(100dvh-210px)]">
        {/* Zoom bar, as in Google Sheets */}
        <div className="flex h-10 shrink-0 items-center gap-1 border-b border-[#c0c0c0] bg-[#f8f9fa] px-2 text-[#444746]" role="group" aria-label="Zoom">
          <button type="button" className={zoomButton} onClick={() => setZoom(zoom - 0.1)} disabled={zoom <= MIN_ZOOM} aria-label="Zoom out">
            <PiMagnifyingGlassMinusBold className="h-4 w-4" />
          </button>
          <select
            value={ZOOMS.includes(zoom) ? String(zoom) : 'custom'}
            onChange={(e) => setZoom(Number(e.target.value))}
            aria-label="Zoom level"
            className="h-8 rounded-md border border-[#dadce0] bg-[#ffffff] px-2 text-sm text-[#1f1f1f] tabular-nums"
          >
            {!ZOOMS.includes(zoom) && <option value="custom">{Math.round(zoom * 100)}%</option>}
            {ZOOMS.map((z) => <option key={z} value={z}>{Math.round(z * 100)}%</option>)}
          </select>
          <button type="button" className={zoomButton} onClick={() => setZoom(zoom + 0.1)} disabled={zoom >= MAX_ZOOM} aria-label="Zoom in">
            <PiMagnifyingGlassPlusBold className="h-4 w-4" />
          </button>
          <span className="ml-auto hidden text-xs text-[#5f6368] sm:inline">Ctrl + scroll to zoom</span>
          <span className="ml-auto text-xs text-[#5f6368] sm:hidden">Pinch to zoom</span>
        </div>
        <div ref={scrollerRef} key={active} tabIndex={0} role="region" aria-label={`Allocation chart ${active ?? ''}`} className="relative min-h-0 flex-1 touch-pan-x touch-pan-y overflow-auto overscroll-contain outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1a73e8]">
          {chart ? (
            <div style={{ zoom }}>
              <Sheet chart={chart} />
            </div>
          ) : chartQ.isError ? (
            <p role="alert" className="p-10 text-center text-sm text-[#1f1f1f]">
              {(chartQ.error as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'The chart could not be loaded. Please try again.'}
            </p>
          ) : (
            <SheetSkeleton />
          )}
        </div>
        <div className="flex h-11 shrink-0 overflow-x-auto border-t border-[#c0c0c0] bg-[#f8f9fa] pl-[46px]" role="group" aria-label="Months">
          {tabs.map((tab) => (
            <button
              key={tab}
              type="button"
              aria-pressed={tab === active}
              onClick={() => setPicked(tab)}
              className={`shrink-0 whitespace-nowrap px-5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1a73e8] ${tab === active ? 'bg-[#e1e9f7] font-bold text-[#0b57d0]' : 'text-[#444746] hover:bg-[#eceff1]'}`}
            >
              {tab.trim()}
            </button>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
