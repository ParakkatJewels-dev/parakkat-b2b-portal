import type { Metadata, Viewport } from 'next';
import { Geist_Mono } from 'next/font/google';
import type { ReactNode } from 'react';
import { AppProviders } from '@/AppProviders';
import '@/styles/index.css';

// Fixed-width text (`font-mono`, see tailwind.config.ts): booking IDs, invoice numbers, GSTIN and PAN.
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono', display: 'swap' });

export const metadata: Metadata = {
  title: 'B2B Resort Booking Portal',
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
    <html lang="en" className={geistMono.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
