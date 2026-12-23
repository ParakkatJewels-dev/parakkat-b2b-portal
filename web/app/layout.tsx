import type { Metadata, Viewport } from 'next';
import { Geist_Mono, Questrial } from 'next/font/google';
import type { ReactNode } from 'react';
import { AppProviders } from '@/AppProviders';
import '@/styles/index.css';

// The default font for all text (see tailwind.config.ts). It has one weight; browsers thicken it for bold.
const questrial = Questrial({ weight: '400', subsets: ['latin'], variable: '--font-sans', display: 'swap', fallback: ['system-ui', 'sans-serif'] });
// Fixed-width text (`font-mono`, see tailwind.config.ts): booking IDs, invoice numbers, GSTIN and PAN.
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono', display: 'swap' });

export const metadata: Metadata = {
  title: 'B2B Property Booking Portal',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

// Apply the saved theme before first paint to avoid a light flash.
const THEME_SCRIPT = `(function () {
  try {
    var t = localStorage.getItem('theme');
    if (t === 'dark') document.documentElement.classList.add('dark');
  } catch (e) {}
})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The theme script adds `dark` to <html> before React hydrates it.
    <html lang="en" className={`${questrial.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
