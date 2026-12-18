import { useThemeStore } from '../store/themeStore';
import { PiSunLight, PiMoonLight } from 'react-icons/pi';

// Some browsers ship the View Transitions API without types yet.
type DocumentWithVT = Document & {
  startViewTransition?: (cb: () => void) => { ready: Promise<void> };
};

export function ThemeToggle() {
  const { theme, toggleTheme } = useThemeStore();
  const isDark = theme === 'dark';

  const handleToggle = (event: React.MouseEvent<HTMLButtonElement>) => {
    const doc = document as DocumentWithVT;
    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;

    // Fallback: no View Transitions support or user prefers reduced motion.
    if (!doc.startViewTransition || prefersReducedMotion) {
      toggleTheme();
      return;
    }

    // Origin of the wave = centre of the button that was clicked.
    const rect = event.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    // Radius needed to cover the whole viewport from that point.
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );

    const transition = doc.startViewTransition(() => {
      toggleTheme();
    });

    transition.ready.then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 550,
          easing: 'cubic-bezier(0.16, 0.84, 0.44, 1)',
          pseudoElement: '::view-transition-new(root)',
        },
      );
    });
  };

  // A pill switch: sun on the left, moon on the right, and a knob that glides to the active side.
  // Light: black knob with a lime sun. Dark: lime knob with a black moon. Colours are fixed hex
  // values (not theme utilities) so it looks the same on the sign-in pages and inside the portal.
  return (
    <button
      onClick={handleToggle}
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label="Dark mode"
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="group relative flex h-11 w-[84px] shrink-0 items-center rounded-full bg-[#fff] p-1 ring-1 ring-inset ring-[#151515]/15 transition-colors duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#151515]/30 dark:bg-[#1c1c20] dark:ring-white/10 dark:focus-visible:ring-[#eef36b]/50"
    >
      {/* Resting icons on the track */}
      <span className="pointer-events-none absolute inset-y-0 left-0 flex w-1/2 items-center justify-center text-[#151515]/35 dark:text-white/35">
        <PiSunLight className="h-[18px] w-[18px]" />
      </span>
      <span className="pointer-events-none absolute inset-y-0 right-0 flex w-1/2 items-center justify-center text-[#151515]/35 dark:text-white/35">
        <PiMoonLight className="h-[18px] w-[18px]" />
      </span>

      {/* Sliding knob carrying the active icon */}
      <span
        className={`relative z-10 flex h-9 w-9 items-center justify-center rounded-full shadow-[0_2px_8px_rgba(0,0,0,0.18)] transition-[transform,background-color] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-active:scale-95 ${
          isDark ? 'translate-x-[40px] bg-[#eef36b] text-[#151515]' : 'translate-x-0 bg-[#151515] text-[#eef36b]'
        }`}
      >
        <PiSunLight
          className={`absolute h-[18px] w-[18px] transition-all duration-500 ${isDark ? 'rotate-90 scale-0 opacity-0' : 'rotate-0 scale-100 opacity-100'}`}
        />
        <PiMoonLight
          className={`absolute h-[18px] w-[18px] transition-all duration-500 ${isDark ? 'rotate-0 scale-100 opacity-100' : '-rotate-90 scale-0 opacity-0'}`}
        />
      </span>
    </button>
  );
}
