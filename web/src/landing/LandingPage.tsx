'use client';

import { useQuery } from '@tanstack/react-query';
import { PiArrowRightBold, PiBedLight, PiChatCircleTextLight, PiMapPinLight, PiTagLight, PiWalletLight } from 'react-icons/pi';
import { Link } from '../lib/router';
import { httpClient } from '../api/httpClient';
import { BrandMark } from '../auth/AuthLayout';
import { Photo } from '../shared/Photo';

/** What the server's /catalog/showcase gives: no prices, open to anyone. */
interface ShowcaseProperty {
  id: string;
  name: string;
  location: string;
  description: string;
  features: string[];
  photos: string[];
  totalRooms: number | null;
  categories: { id: string; name: string; maxGuests: number; guestsText?: string; photo?: string }[];
}

const getShowcase = async (): Promise<ShowcaseProperty[]> => (await httpClient.get('/catalog/showcase')).data.properties;

// A warm, quiet page so the resort photos carry the colour. The lemon is Parakkat's own accent.
const INK = 'text-[#1f1b16]';
const SOFT = 'text-[#5e554a]';
const MUTED = 'text-[#7b7266]';

const BENEFITS = [
  { icon: PiTagLight, title: 'Partner rates', text: 'Your agency’s own price for every room and season, shown before you book.' },
  { icon: PiBedLight, title: 'Live rooms', text: 'See which rooms are free on your dates and book them in a few steps.' },
  { icon: PiWalletLight, title: 'Credit and payments', text: 'Your credit, invoices and payments in one place.' },
  { icon: PiChatCircleTextLight, title: 'Share with guests', text: 'Send a room’s photos to a guest on WhatsApp, without your price.' },
];

const STEPS = [
  { title: 'Register your agency', text: 'Your business, contact and address details. It takes a few minutes.' },
  { title: 'Add GST and PAN', text: 'Upload your business proof so we can check it.' },
  { title: 'We verify', text: 'Our sales team checks the details, and you hear from us.' },
  { title: 'Sign in and book', text: 'Your login opens partner rates and live rooms.' },
];

export function LandingPage() {
  const { data: properties = [], isLoading } = useQuery({ queryKey: ['showcase'], queryFn: getShowcase, staleTime: 10 * 60_000 });
  const hero = '/landing/parakkat-nature-resort.jpg';
  const rooms = properties.reduce((s, p) => s + (p.totalRooms ?? 0), 0);
  const categories = properties.reduce((s, p) => s + p.categories.length, 0);

  return (
    <div className={`min-h-dvh bg-[#f7f4ee] font-sans ${INK}`}>
      {/* Hero: one resort photo, edge to edge, with the headline centred on it. */}
      <header className="relative isolate min-h-[640px] overflow-hidden bg-[#1f1b16] text-white lg:min-h-[88dvh]">
        <img src={hero} alt="Parakkat Nature Resort in the misty tea hills of Munnar" fetchPriority="high" className="absolute inset-0 -z-10 h-full w-full object-cover" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-black/50" />
        <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t from-black/50 to-transparent" />

        <nav className="mx-auto flex max-w-[1400px] items-center justify-between gap-4 px-5 py-5 sm:px-8">
          <Link to="/" className="flex items-end gap-1.5">
            <BrandMark className="h-12 w-[39px] sm:h-16 sm:w-[52px]" />
            <span className="-mb-[3px] leading-tight">
              <span className="block text-lg font-bold leading-none sm:text-2xl sm:leading-none">Parakkat</span>
              <span className="mt-0.5 block text-xs leading-none text-white/70 sm:text-sm sm:leading-none">B2B Partner Portal</span>
            </span>
          </Link>
          <div className="flex items-center gap-6">
            <a href="#properties" className="hidden text-sm text-white/80 transition-colors hover:text-white md:block">Properties</a>
            <a href="#why" className="hidden text-sm text-white/80 transition-colors hover:text-white md:block">Why partner</a>
            <a href="#join" className="hidden text-sm text-white/80 transition-colors hover:text-white md:block">How to join</a>
            <Link to="/login" className="flex h-9 items-center rounded-full bg-white px-4 text-sm font-bold sm:h-10 sm:px-5 text-[#151515] transition-colors hover:bg-white/90">Sign in</Link>
          </div>
        </nav>

        <div className="mx-auto flex max-w-[1400px] flex-col items-center justify-center text-center px-5 pb-16 pt-16 sm:px-8 lg:min-h-[calc(88dvh-88px)] lg:pb-24 lg:pt-8">
          <p className="mb-4 flex items-center justify-center gap-2 text-xs text-white/80 sm:mb-5 sm:text-sm">
            <span className="h-2 w-2 rounded-full bg-[#eef36b]" />
            For travel agents and agencies
          </p>
          <h1 className="max-w-[820px] text-[30px] font-bold leading-[1.1] tracking-[-0.02em] sm:text-[56px] lg:text-[68px]">
            Book Parakkat stays for your guests at partner rates
          </h1>
          <p className="mt-4 max-w-[560px] text-sm leading-relaxed sm:mt-6 sm:text-lg text-white/80">
            Rooms in Munnar’s hills and by the river, with your own agency price, live availability and booking in one place.
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-2 sm:mt-9 sm:gap-3">
            <Link to="/login" className="flex h-11 items-center gap-2 rounded-full bg-[#eef36b] px-5 text-sm font-bold text-[#151515] transition-colors hover:bg-[#e4ea55] sm:h-12 sm:px-7 sm:text-base">
              Sign in to book <PiArrowRightBold aria-hidden className="h-4 w-4" />
            </Link>
            <Link to="/onboarding/register" className="flex h-11 items-center rounded-full border border-white/60 px-5 text-sm font-bold text-white transition-colors hover:border-white hover:bg-white/10 sm:h-12 sm:px-7 sm:text-base">
              Register your agency
            </Link>
          </div>
          {properties.length > 0 && (
            <dl className="mt-10 flex flex-wrap justify-center gap-x-8 gap-y-4 sm:mt-14 sm:gap-x-12">
              {[
                [properties.length, properties.length === 1 ? 'Property' : 'Properties'],
                ...(rooms > 0 ? [[rooms, 'Rooms']] : []),
                [categories, 'Room categories'],
              ].map(([n, label]) => (
                <div key={label} className="flex flex-col-reverse">
                  <dt className="mt-1 text-xs text-white/70 sm:text-sm">{label}</dt>
                  <dd className="text-[24px] sm:text-[32px] font-bold leading-none tabular-nums">{n}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </header>

      <main>
        {/* Why partner */}
        <section id="why" className="mx-auto max-w-[1400px] scroll-mt-6 px-5 py-20 sm:px-8 lg:py-28">
          <div className="grid gap-12 lg:grid-cols-[1fr_2fr] lg:gap-16">
            <div>
              <h2 className="text-[26px] font-bold leading-tight sm:text-[40px]">Why book through the portal</h2>
              <p className={`mt-4 max-w-sm text-base leading-relaxed ${SOFT}`}>Made for agencies who send guests to Parakkat, so you can quote and book without waiting on a call.</p>
            </div>
            <ul className="grid gap-x-10 gap-y-10 sm:grid-cols-2">
              {BENEFITS.map(({ icon: Icon, title, text }) => (
                <li key={title} className="border-t border-[#1f1b16]/10 pt-6">
                  <Icon aria-hidden className={`h-7 w-7 ${SOFT}`} />
                  <h3 className="mt-4 text-lg font-bold">{title}</h3>
                  <p className={`mt-2 text-base leading-relaxed ${SOFT}`}>{text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Properties */}
        <section id="properties" aria-label="Our properties" className="scroll-mt-6 bg-[#fdfbf7] py-20 lg:py-28">
          <div className="mx-auto max-w-[1400px] px-5 sm:px-8">
            <h2 className="text-[26px] font-bold leading-tight sm:text-[40px]">Our properties</h2>
            <p className={`mt-3 max-w-xl text-base leading-relaxed ${SOFT}`}>Where your guests stay.</p>
            <div className="mt-14 space-y-20 lg:space-y-28">
              {isLoading && <div className="aspect-[3/2] max-h-[460px] w-full animate-pulse rounded-[24px] bg-[#efe9df] md:w-[58%]" />}
              {properties.map((p, i) => <PropertyShowcase key={p.id} property={p} index={i} />)}
            </div>
          </div>
        </section>

        {/* How to join */}
        <section id="join" className="mx-auto max-w-[1400px] scroll-mt-6 px-5 py-20 sm:px-8 lg:py-28">
          <h2 className="text-[26px] font-bold leading-tight sm:text-[40px]">How to join</h2>
          <ol className="mt-12 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <span className={`text-sm tabular-nums ${MUTED}`}>Step {i + 1}</span>
                <div className="mt-3 h-px bg-[#1f1b16]/15" />
                <h3 className="mt-5 text-lg font-bold">{s.title}</h3>
                <p className={`mt-2 text-base leading-relaxed ${SOFT}`}>{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Closing call to action */}
        <section className="px-5 pb-20 sm:px-8">
          <div className="mx-auto flex max-w-[1400px] flex-col items-start justify-between gap-8 rounded-[28px] bg-[#151515] px-8 py-12 text-white sm:px-12 lg:flex-row lg:items-center lg:py-16">
            <div>
              <h2 className="text-[24px] font-bold leading-tight sm:text-[36px]">Already a partner?</h2>
              <p className="mt-3 text-base text-white/70">Sign in to see your rates and book a room.</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link to="/login" className="flex h-12 items-center gap-2 rounded-full bg-[#eef36b] px-7 text-base font-bold text-[#151515] transition-colors hover:bg-[#e4ea55]">
                Sign in <PiArrowRightBold aria-hidden className="h-4 w-4" />
              </Link>
              <Link to="/onboarding/register" className="flex h-12 items-center rounded-full border border-white/25 px-6 text-base font-bold transition-colors hover:bg-white/10">
                Register your agency
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#1f1b16]/10">
        <div className={`mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm sm:px-8 ${MUTED}`}>
          <span className="flex items-center gap-2"><BrandMark className="h-6 w-5 text-[#1f1b16]" /> © {new Date().getFullYear()} Parakkat Nature Resorts</span>
          <Link to="/privacy" className="transition-colors hover:text-[#1f1b16]">Privacy policy</Link>
        </div>
      </footer>
    </div>
  );
}

/** A chosen photo for a property, shown before its catalogue photos. */
const OWN_PHOTOS: Record<string, string> = {
  'parakkat nature resort': '/landing/parakkat-nature-resort.jpg',
  'riverescape by parakkat': '/landing/riverescape-by-parakkat.jpg',
};

/** One property as a row: a wide photo on one side, its name and facts on the other, sides taking turns. */
function PropertyShowcase({ property: p, index }: { property: ShowcaseProperty; index: number }) {
  const main = OWN_PHOTOS[p.name.toLowerCase()] ?? p.photos[0];
  const flip = index % 2 === 1;
  return (
    <article aria-label={p.name} className="grid items-center gap-8 md:grid-cols-[7fr_5fr] md:gap-14">
      <div className={`aspect-[3/2] max-h-[460px] w-full overflow-hidden rounded-[24px] bg-[#efe9df] ${flip ? 'md:order-2' : ''}`}>
        {main && <Photo src={main} alt={p.name} sizes="(min-width: 768px) 55vw, 95vw" className="h-full w-full object-cover" />}
      </div>
      <div className={flip ? 'md:order-1' : ''}>
        <span className={`text-sm tabular-nums ${MUTED}`}>{String(index + 1).padStart(2, '0')}</span>
        <h3 className="mt-3 text-[24px] font-bold leading-tight sm:text-[40px]">{p.name}</h3>
        {p.location && <p className={`mt-3 flex items-center gap-1.5 text-base ${SOFT}`}><PiMapPinLight aria-hidden className="h-5 w-5" />{p.location}</p>}
        {p.description && <p className={`mt-5 line-clamp-4 text-base leading-relaxed ${SOFT}`}>{p.description}</p>}
        <dl className="mt-8 flex gap-10 border-t border-[#1f1b16]/10 pt-6">
          {p.totalRooms != null && (
            <div className="flex flex-col-reverse"><dt className={`mt-1 text-sm ${MUTED}`}>Rooms</dt><dd className="text-[32px] font-bold leading-none tabular-nums">{p.totalRooms}</dd></div>
          )}
          <div className="flex flex-col-reverse"><dt className={`mt-1 text-sm ${MUTED}`}>Room categories</dt><dd className="text-[32px] font-bold leading-none tabular-nums">{p.categories.length}</dd></div>
        </dl>
        <Link to="/login" aria-label={`Sign in to book ${p.name}`} className="mt-8 inline-flex h-12 items-center gap-2 rounded-full bg-[#151515] px-6 text-base font-bold text-white transition-colors hover:bg-[#2b2620]">
          Book this property <PiArrowRightBold aria-hidden className="h-4 w-4" />
        </Link>
      </div>
    </article>
  );
}
