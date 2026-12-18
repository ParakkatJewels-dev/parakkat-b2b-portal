import type { CSSProperties, ReactNode } from 'react';
import localFont from 'next/font/local';
import { Link } from '../lib/router';
import { ThemeToggle } from '../components/ThemeToggle';
import natureLogo from './parakkat-nature-logo-white.png';

/*
 * Shared look of the public pages (sign-in, partner registration, resume application): a white
 * page with an indigo panel on the left and the form on the right. Change the theme here and
 * every one of those pages follows.
 */

// Century Gothic is a licensed font, so it can't be bundled: it is used where it is installed (it often
// comes with Microsoft Office). Everyone else gets Questrial, a free font that looks very similar.
// Questrial has a single weight, so these heavier ones were made from it (see fonts/OFL-Questrial.txt).
const questrial = localFont({
  src: [
    { path: './fonts/questrial-medium.woff2', weight: '500' },
    { path: './fonts/questrial-semibold.woff2', weight: '600' },
    { path: './fonts/questrial-bold.woff2', weight: '700' },
  ],
  display: 'swap',
});
/** The portal-wide font (sign-in pages, AppShell and dialogs). Normal text is medium weight. */
export const PORTAL_FONT: CSSProperties = {
  fontFamily: `'Century Gothic', CenturyGothic, ${questrial.style.fontFamily}, sans-serif`,
  fontWeight: 500,
};

/** "Parakkat" large, with "B2B Portal" on its own line underneath, both in the page's font. */
function BrandName({ scriptClass, restClass, className = '' }: { scriptClass: string; restClass: string; className?: string }) {
  return (
    <span className={`flex flex-col ${className}`}>
      <span className={`leading-none ${scriptClass}`}>Parakkat</span>
      <span className={`leading-tight ${restClass}`}>B2B Portal</span>
    </span>
  );
}

/** The theme highlight colour (the panel); buttons, links and focus rings are ink black. */
export const ACCENT = '#eef36b';

/** Fills the outside of a rounded corner with the page colour (the notch's concave edges). */
const INVERSE_CORNER: CSSProperties = {
  background: 'radial-gradient(circle at 0 0, transparent 22px, var(--card) 22.5px)',
};

// The global stylesheet forces slate colours on `.dark input` and `.dark .bg-white` with
// !important, so these use `bg-[#fff]` and important dark-mode utilities for their own palette.
export const inputClass =
  // Fields sit visibly off the page in both themes: a darker edge on light, a lighter fill and edge on dark.
  'h-11 w-full rounded-xl border border-[#cbd5e1] bg-[#fff] px-3.5 text-base text-[#0f172a] placeholder-[#8b95a5] outline-none transition-colors ' +
  'focus:border-[#151515] focus:ring-4 focus:ring-[#151515]/10 ' +
  'disabled:cursor-not-allowed disabled:!bg-[#f1f5f9] disabled:text-[#64748b] ' +
  'dark:!border-[#475569] dark:!bg-[#1e293b] dark:!text-[#f8fafc] dark:!placeholder-[#94a3b8] dark:focus:!border-[#eef36b] dark:disabled:!bg-[#111a2e] dark:disabled:!text-[#64748b]';

export const labelClass = 'block text-base font-medium text-[#1e293b] dark:text-[#e2e8f0]';

export const primaryButtonClass =
  'flex h-11 items-center justify-center gap-2 rounded-xl bg-[#151515] px-5 text-base font-medium text-white transition-[background-color,transform] ' +
  'hover:bg-[#2e2e2e] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#151515]/20 active:scale-[0.98] disabled:opacity-60 ' +
  'dark:bg-[#eef36b] dark:text-[#151515] dark:hover:bg-[#e2e75a]';

export const secondaryButtonClass =
  'flex h-11 items-center justify-center gap-2 rounded-xl border border-[#e2e8f0] bg-[#fff] px-5 text-base font-medium text-[#1e293b] transition-colors ' +
  'hover:bg-[#f1f5f9] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#151515]/15 disabled:opacity-60 ' +
  'dark:border-[#1e293b] dark:bg-[#0b1324] dark:text-[#e2e8f0] dark:hover:bg-[#131c33]';

export const linkClass =
  'text-[#151515] underline underline-offset-2 transition-colors hover:text-[#000] dark:text-[#eef36b] dark:hover:text-[#f6f9a8]';

export const mutedTextClass = 'text-[#64748b] dark:text-[#94a3b8]';

/** Translucent card and chip used on the indigo panel. */
export const panelCardClass = 'rounded-2xl border border-black/10 bg-white/40 p-5 text-[#151515] backdrop-blur-sm';
export const panelChipClass = 'rounded-full border border-black/20 px-3 py-1.5 text-sm font-medium text-[#151515]/80';

export function Spinner() {
  return (
    <svg className="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  );
}

/**
 * The Parakkat Nature logo (trees over "NATURE"), drawn in the current text colour: the logo file
 * is used as a mask, so it is white on the indigo panel and indigo on the white page. The logo's
 * shape is 4:5, so give it a width that is 0.8 of its height.
 */
export function BrandMark({ className }: { className: string }) {
  const mask = `url(${natureLogo.src})`;
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 bg-current ${className}`}
      style={{
        maskImage: mask,
        WebkitMaskImage: mask,
        maskSize: 'contain',
        WebkitMaskSize: 'contain',
        maskRepeat: 'no-repeat',
        WebkitMaskRepeat: 'no-repeat',
        maskPosition: 'center',
        WebkitMaskPosition: 'center',
      }}
    />
  );
}

/**
 * The portal's name with the logo, above the form. On large screens the name sits on the indigo
 * panel instead, so this copy only shows on small screens.
 */
export function Brand({ linkToLogin = false }: { linkToLogin?: boolean }) {
  const content = (
    <>
      <BrandMark className="h-11 w-9 text-[#151515] dark:text-[#eef36b]" />
      <BrandName
        scriptClass="text-[22px] text-[#1e293b] dark:text-[#e2e8f0]"
        restClass="text-sm tracking-wide text-[#64748b] dark:text-[#94a3b8]"
      />
    </>
  );
  return linkToLogin ? (
    <Link to="/login" className="mb-5 flex w-fit items-end gap-2.5 lg:hidden">
      {content}
    </Link>
  ) : (
    <div className="mb-5 flex items-end gap-2.5 lg:hidden">{content}</div>
  );
}

/**
 * An architectural line drawing on the indigo panel: a faint grid, a few rings, a horizon and
 * two rows of colonnade arches in thin white lines, fading out towards the top.
 */
function StructureBackdrop() {
  const W = 600;
  const H = 900;
  // An arch: two posts rising from the bottom edge, joined by a half-circle at `top`.
  const arch = (x: number, width: number, top: number) =>
    `M ${x} ${H} V ${top} A ${width / 2} ${width / 2} 0 0 1 ${x + width} ${top} V ${H}`;
  const backRow = Array.from({ length: 9 }, (_, i) => -30 + i * 76);
  const frontRow = Array.from({ length: 5 }, (_, i) => -40 + i * 150);
  const rings = Array.from({ length: 9 }, (_, i) => 60 + i * 46);

  return (
    <svg
      className="absolute inset-0 h-full w-full"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        {/* The theme yellow, with a small tone shift within that one colour */}
        <linearGradient id="st-base" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#eef36b" />
          <stop offset="1" stopColor="#e5ea5c" />
        </linearGradient>
        <pattern id="st-grid" width="30" height="30" patternUnits="userSpaceOnUse">
          <path d="M 30 0 H 0 V 30" fill="none" stroke="#151515" strokeOpacity="0.06" strokeWidth="1" />
        </pattern>
        {/* Lines fade out towards the top-left so the panel stays calm there */}
        <linearGradient id="st-fade" x1="0.1" y1="0" x2="0.5" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.15" />
          <stop offset="0.6" stopColor="#ffffff" stopOpacity="1" />
        </linearGradient>
        <mask id="st-mask">
          <rect width={W} height={H} fill="url(#st-fade)" />
        </mask>
      </defs>

      <rect width={W} height={H} fill="url(#st-base)" />

      <g mask="url(#st-mask)" fill="none" stroke="#151515">
        <rect width={W} height={H} fill="url(#st-grid)" stroke="none" />

        {rings.map((r, i) => (
          <circle key={r} cx="470" cy="210" r={r} strokeOpacity={0.14 - i * 0.012} strokeWidth="1" />
        ))}

        {/* Horizon */}
        <line x1="0" y1="430" x2={W} y2="430" strokeOpacity="0.18" />

        {/* Back colonnade */}
        {backRow.map((x) => (
          <path key={`b${x}`} d={arch(x, 56, 470)} strokeOpacity="0.12" strokeWidth="1" />
        ))}
        {/* Front colonnade, each arch with an inner reveal */}
        {frontRow.map((x) => (
          <g key={`f${x}`}>
            <path d={arch(x, 120, 560)} strokeOpacity="0.26" strokeWidth="1.2" />
            <path d={arch(x + 12, 96, 566)} strokeOpacity="0.1" strokeWidth="1" />
          </g>
        ))}
      </g>
    </svg>
  );
}

interface AuthShellProps {
  /** Label for the indigo panel, for screen readers. */
  panelLabel: string;
  /** Content laid over the bottom of the indigo panel (chips, cards). */
  panel: ReactNode;
  /** Optional controls set into a notch cut into the panel's bottom-right corner. */
  notch?: ReactNode;
  /** `start` for long forms that should begin at the top instead of centring. */
  align?: 'center' | 'start';
  children: ReactNode;
}

/** White page, indigo panel on the left (large screens only), content on the right. */
export function AuthShell({ panelLabel, panel, notch, align = 'center', children }: AuthShellProps) {
  return (
    <div
      style={PORTAL_FONT}
      className="relative min-h-screen bg-[var(--card)] antialiased [--card:#ffffff] dark:[--card:#0f172a]"
    >
      {/* The page is plain white here, so the switch gets a faint grey track to stay visible. */}
      <div className="absolute right-4 top-4 z-20 [&>button]:!bg-[#f2f2ef] dark:[&>button]:!bg-[#1c1c20]">
        <ThemeToggle />
      </div>

      <div className="grid min-h-screen animate-fade-in lg:grid-cols-2">
        <section
          aria-label={panelLabel}
          className={`sticky top-0 m-4 hidden h-[calc(100vh-2rem)] min-h-[560px] flex-col overflow-hidden rounded-[22px] bg-[#eef36b] lg:flex ${notch ? 'rounded-br-none' : ''}`}
        >
          <StructureBackdrop />

          {/* Name at the top and content at the bottom share one column, so they can never overlap */}
          <Link to="/login" className="relative ml-8 mt-12 flex w-fit shrink-0 items-end gap-2 text-[#151515]">
            <BrandMark className="h-16 w-[51px]" />
            {/* Nudged 5px down beside the logo; the logo itself stays put. */}
            <BrandName className="relative top-[5px]" scriptClass="text-[28px]" restClass="text-base tracking-wide text-[#151515]/70" />
          </Link>

          <div className={`relative mx-5 mt-auto max-w-xl space-y-3 pt-6 ${notch ? 'mb-[84px]' : 'mb-5'}`}>{panel}</div>

          {notch && (
            <div className="absolute bottom-0 right-0 flex gap-2 rounded-tl-[22px] bg-[var(--card)] pl-3 pt-3">
              <span className="pointer-events-none absolute -top-[22px] right-0 h-[22px] w-[22px]" style={INVERSE_CORNER} />
              <span className="pointer-events-none absolute bottom-0 -left-[22px] h-[22px] w-[22px]" style={INVERSE_CORNER} />
              {notch}
            </div>
          )}
        </section>

        <section
          className={`flex px-6 py-20 sm:px-10 lg:px-16 ${align === 'center' ? 'items-center' : 'items-start lg:py-16'}`}
        >
          {children}
        </section>
      </div>
    </div>
  );
}
