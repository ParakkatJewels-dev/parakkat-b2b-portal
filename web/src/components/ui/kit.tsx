import { type ButtonHTMLAttributes, type ReactNode, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Icons } from '../layout/icons';
import { PAGE_SIZE, usePage } from '../../hooks/usePage';
import { Pagination, type PaginationProps } from './Pagination';
import { Skeleton, SkeletonRows } from './Skeleton';

/*
 * Shared building blocks for the pages after sign-in. Colours come from the portal theme
 * (`--ink`, `--muted`, `--surface`, `--inner`, `--line`, `--primary`, `--accent`), defined on
 * AppShell's `.portal` root in styles/index.css, so light and dark mode follow automatically.
 */

/** ₹ formatter used across admin pages. */
export function inr(n: number): string {
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

// --- Page header --------------------------------------------------------------
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="!leading-tight text-[var(--ink)]">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-[var(--muted)]">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center justify-end gap-2 max-sm:ml-auto">{actions}</div>}
    </div>
  );
}

// --- Tabs: a segmented pill control -------------------------------------------
export interface TabDef {
  key: string;
  label: string;
  count?: number;
}
export function Tabs({ tabs, active, onChange }: { tabs: TabDef[]; active: string; onChange: (k: string) => void }) {
  return (
    <div className="mb-4 inline-flex max-w-full gap-1 overflow-x-auto rounded-full bg-[var(--surface)] p-1 [scrollbar-width:none] sm:flex-wrap">
      {tabs.map((t) => {
        const on = active === t.key;
        return (
          <button
            key={t.key}
            onClick={() => onChange(t.key)}
            className={`flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm transition-colors ${
              on ? 'bg-[var(--primary)] text-[var(--on-primary)]' : 'text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            {t.label}
            {t.count != null && <span className={`text-xs tabular-nums ${on ? 'opacity-75' : ''}`}>{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

// --- Badge: a soft pill with a status dot --------------------------------------
export type Tone = 'green' | 'red' | 'amber' | 'blue' | 'slate' | 'violet' | 'sky';
const DOT: Record<Tone, string> = {
  green: 'bg-[#22a06b]',
  red: 'bg-[#e5484d]',
  amber: 'bg-[#e0a33a]',
  blue: 'bg-[var(--accent)]',
  slate: 'bg-[var(--muted)]',
  violet: 'bg-[#8b5cf6]',
  sky: 'bg-[#0ea5e9]',
};
export function Badge({ tone = 'slate', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--inner)] px-2.5 py-1 text-xs text-[var(--ink)]">
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT[tone]}`} />
      {children}
    </span>
  );
}

// --- Button -------------------------------------------------------------------
type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';
const VARIANT: Record<Variant, string> = {
  primary: 'bg-[var(--primary)] text-[var(--on-primary)] hover:bg-[var(--primary-hover)]',
  secondary: 'bg-[var(--surface)] text-[var(--ink)] ring-1 ring-inset ring-[var(--line)] hover:bg-[var(--inner)]',
  danger: 'bg-[var(--surface)] text-[#d93036] ring-1 ring-inset ring-[#f3c4c6] hover:bg-[#fdf1f1] dark:ring-[#5c2a2c] dark:hover:bg-[#2a1718]',
  ghost: 'text-[var(--muted)] hover:bg-[var(--inner)] hover:text-[var(--ink)]',
};
export function Button({
  variant = 'secondary',
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      className={`inline-flex h-11 items-center gap-1.5 rounded-full px-5 text-sm font-bold transition-colors disabled:opacity-50 ${VARIANT[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

// --- Search input -------------------------------------------------------------
export function SearchInput({
  value,
  onChange,
  placeholder = 'Search…',
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="flex h-10 w-full items-center gap-2 rounded-full bg-[var(--surface)] px-4 sm:w-auto">
      <Icons.search className="h-4 w-4 shrink-0 text-[var(--muted)]" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="min-w-0 flex-1 !bg-transparent text-sm sm:w-56 sm:flex-none text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
      />
    </div>
  );
}

export function Select({
  value,
  onChange,
  options,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  /** Replaces the default pill styling, e.g. to match the inputs in a form. */
  className?: string;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={
        className ??
        'h-10 cursor-pointer rounded-full border-0 bg-[var(--surface)] px-4 pr-8 text-sm text-[var(--ink)] outline-none ring-1 ring-inset ring-transparent focus:ring-[var(--accent)]'
      }
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="toolbar mb-4 flex flex-wrap items-center gap-2">{children}</div>;
}

// --- Card ---------------------------------------------------------------------
export function Card({
  title,
  action,
  children,
  className = '',
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-[24px] bg-[var(--surface)] ${className}`}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3 px-5 pb-1 pt-5">
          {title && <h2 className="text-lg text-[var(--ink)]">{title}</h2>}
          {action}
        </div>
      )}
      <div className="p-5">{children}</div>
    </div>
  );
}

// --- Stat tile ----------------------------------------------------------------
export function Stat({
  label,
  value,
  tone = 'slate',
  hint,
  className = '',
  loading = false,
}: {
  label: string;
  value: ReactNode;
  tone?: Tone;
  hint?: string;
  className?: string;
  /** While the figure is still loading, show a grey bar instead of a number. */
  loading?: boolean;
}) {
  return (
    // Same sizes as the dashboard's figures, so every page's numbers look alike.
    <div className={`flex min-h-[84px] min-w-0 flex-col justify-between rounded-[18px] bg-[var(--surface)] p-3.5 sm:min-h-[148px] sm:rounded-[22px] sm:p-4 text-[var(--ink)] ${className}`}>
      <div className="flex items-center gap-2 text-sm font-semibold leading-snug sm:text-base">
        <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[tone]}`} />
        <span className="opacity-75">{label}</span>
      </div>
      <div className="mt-2 sm:mt-5">
        {loading ? <Skeleton className="h-7 w-16 sm:h-9 sm:w-20" /> : <div className="stat-value break-words text-[22px] font-bold leading-tight tabular-nums sm:text-[32px] 2xl:text-[38px]">{value}</div>}
        {hint && <div className="mt-1.5 text-sm text-[var(--muted)]">{hint}</div>}
      </div>
    </div>
  );
}

// --- Data table ---------------------------------------------------------------
export interface Column<T> {
  header: string;
  render: (row: T) => ReactNode;
  align?: 'right' | 'center';
  className?: string;
}
/**
 * A table shown a page at a time. Lists that arrive whole are split into pages here; for those the
 * server splits, `rows` is the current page and `paging` says which one it is.
 */
export function DataTable<T>({
  columns,
  rows: given,
  rowKey,
  empty = 'Nothing to show.',
  loading = false,
  failed = false,
  onRetry,
  stale = false,
  paging,
  resetPageOn,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  empty?: string;
  /** First load: placeholder rows under the real headings. */
  loading?: boolean;
  /** The list could not be loaded, which must not look like an empty list. */
  failed?: boolean;
  onRetry?: () => void;
  /** The rows are from the previous page while the next one is on its way. */
  stale?: boolean;
  paging?: PaginationProps;
  /** Back to page 1 when this changes: the search and filters. Only for lists that arrive whole. */
  resetPageOn?: string;
}) {
  const [page, setPage] = usePage(resetPageOn);
  const pages = paging ?? { page, pageSize: PAGE_SIZE, total: given.length, onPage: setPage };
  const rows = paging ? given : given.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const alignCls = (a?: 'right' | 'center') => (a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : 'text-left');
  // On a phone each row is a card: the first column is its title, the rest are label and value lines,
  // and an actions column (no heading, or 'Actions') sits along the bottom.
  const isAction = (c: Column<T>) => !c.header.trim() || /^actions?$/i.test(c.header.trim());
  const [titleCol, ...restCols] = columns;
  const actionCols = restCols.filter(isAction);
  const infoCols = restCols.filter((c) => !isAction(c));
  return (
    <>
    <div aria-busy={loading || stale} className={`space-y-3 transition-opacity md:hidden ${stale ? 'opacity-60' : ''}`}>
      {loading && [0, 1, 2].map((i) => (
        <div key={i} className="space-y-3 rounded-[20px] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between gap-3"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-5 w-16 rounded-full" /></div>
          <Skeleton className="h-3 w-3/5" />
          <Skeleton className="h-3 w-1/3" />
        </div>
      ))}
      {!loading && rows.length === 0 && (
        <div className="rounded-[20px] bg-[var(--surface)] px-5 py-8 text-center text-[var(--muted)]">
          {failed ? 'This list could not be loaded.' : empty}
          {failed && onRetry && (
            <button type="button" onClick={onRetry} className="ml-2 text-[var(--ink)] underline underline-offset-2">Try again</button>
          )}
        </div>
      )}
      {!loading && rows.map((row) => (
        <div key={rowKey(row)} className="rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="min-w-0 text-[15px] font-semibold text-[var(--ink)]">{titleCol?.render(row)}</div>
          {infoCols.length > 0 && (
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-dashed border-[var(--line)] pt-3">
              {infoCols.map((c, i) => (
                <div key={i} className="min-w-0">
                  <dt className="text-[12px] text-[var(--muted)]">{c.header}</dt>
                  <dd className={`mt-0.5 min-w-0 text-sm [overflow-wrap:anywhere] ${c.className ?? 'text-[var(--ink)]'}`}>{c.render(row)}</dd>
                </div>
              ))}
            </dl>
          )}
          {actionCols.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--line)] pt-3">
              {actionCols.map((c, i) => <div key={i} className="min-w-0 max-w-full [&_.flex]:flex-wrap [&_.flex]:justify-end">{c.render(row)}</div>)}
            </div>
          )}
        </div>
      ))}
    </div>
    <div
      aria-busy={loading || stale}
      className={`hidden overflow-x-auto rounded-2xl md:block border border-[var(--field-border)] bg-[var(--surface)] transition-opacity ${stale ? 'opacity-60' : ''}`}
    >
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="text-[11px] uppercase tracking-wider text-[var(--muted)]">
            {columns.map((c, i) => (
              <th key={i} className={`whitespace-nowrap px-4 py-3 font-normal ${alignCls(c.align)}`}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading && <SkeletonRows rows={6} cols={columns.length} />}
          {!loading && rows.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="px-4 py-10 text-left text-[var(--muted)] sm:text-center">
                {failed ? 'This list could not be loaded.' : empty}
                {failed && onRetry && (
                  <button type="button" onClick={onRetry} className="ml-2 text-[var(--ink)] underline underline-offset-2">
                    Try again
                  </button>
                )}
              </td>
            </tr>
          )}
          {rows.map((row) => (
            <tr key={rowKey(row)} className="transition-colors hover:bg-[var(--inner)]">
              {columns.map((c, i) => (
                <td key={i} className={`px-4 py-3 ${alignCls(c.align)} ${c.className ?? 'text-[var(--ink)]'}`}>
                  {c.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    {!loading && <Pagination {...pages} />}
    </>
  );
}

// --- Modal --------------------------------------------------------------------
export function Modal({
  title,
  onClose,
  children,
  footer,
  wide,
  large,
  closeOutside = true,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  /** A large window, for showing a document. */
  large?: boolean;
  /** Whether a click beside the window closes it. */
  closeOutside?: boolean;
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);

  // Rendered into <body>, outside AppShell, so it carries the `portal` theme itself.
  return createPortal(
    <div className="portal !bg-transparent fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4">
      <div className="absolute inset-0 bg-black/40" onClick={closeOutside ? onClose : undefined} />
      <div className={`modal-text relative my-auto w-full rounded-[24px] bg-[var(--surface)] shadow-2xl animate-pop-in ${large ? 'max-w-5xl' : wide ? 'max-w-2xl' : 'max-w-md'}`}>
        <div className="flex items-center justify-between px-5 pb-2 pt-5">
          <h3 className="text-[22px] leading-tight text-[var(--ink)]">{title}</h3>
          <button
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#d93036] font-bold text-[#fff] transition-colors hover:bg-[#b9262c]"
            aria-label="Close"
          >
            ✕
          </button>
        </div>
        <div className={`${large ? 'max-h-[85vh]' : 'max-h-[70vh]'} overflow-y-auto px-5 py-3`}>{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 px-5 pb-5 pt-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

// --- Labeled field (for forms) ------------------------------------------------
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm text-[var(--ink)]">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-[var(--muted)]">{hint}</span>}
    </label>
  );
}

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`h-10 w-full rounded-xl border-0 bg-[var(--inner)] px-3.5 text-sm text-[var(--ink)] outline-none ring-1 ring-inset ring-transparent placeholder:text-[var(--muted)] focus:ring-[var(--accent)] ${props.className ?? ''}`}
    />
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${checked ? 'bg-[var(--primary)]' : 'bg-[var(--line)]'}`}
    >
      <span
        className={`absolute top-0.5 h-5 w-5 rounded-full bg-[var(--surface)] shadow-sm transition-transform ${
          checked ? 'left-[22px]' : 'left-0.5'
        }`}
      />
    </button>
  );
}
