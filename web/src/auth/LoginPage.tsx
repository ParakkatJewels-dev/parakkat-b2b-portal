import { type FormEvent, useState } from 'react';
import { PiArrowLeftLight, PiArrowRightLight, PiBriefcaseLight, PiEyeLight, PiEyeSlashLight, PiMagnifyingGlassLight, PiUserLight } from 'react-icons/pi';
import { Link, useNavigate } from '../lib/router';
import * as authApi from '../api/auth.api';
import { useAuth } from '../hooks/useAuth';
import { startNewSessionSlot } from '../store/sessionSlot';
import {
  AuthShell,
  Brand,
  Spinner,
  inputClass,
  labelClass,
  mutedTextClass,
  panelCardClass,
  panelChipClass,
  primaryButtonClass,
  secondaryButtonClass,
} from './AuthLayout';
import { AlertMessage } from '../components/ui/AlertMessage';

/** What the portal offers partners, cycled through on the panel. */
const HIGHLIGHTS = [
  {
    quote: 'Book rooms at wholesale rates, with live availability across every property.',
    title: 'Wholesale rates',
    detail: 'Live availability for partners',
  },
  {
    quote: 'Get verified in minutes with instant Aadhaar, PAN and GST eKYC checks.',
    title: 'Instant verification',
    detail: 'Fully digital onboarding',
  },
  {
    quote: 'Work on credit or prepaid terms, with markups and limits set for your agency’s tier.',
    title: 'Commercial tiers',
    detail: 'Credit and prepaid modes',
  },
];

export function LoginPage() {
  const navigate = useNavigate();
  const { setSession } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [slide, setSlide] = useState(0);

  const highlight = HIGHLIGHTS[slide];
  const step = (by: number) => setSlide((s) => (s + by + HIGHLIGHTS.length) % HIGHLIGHTS.length);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      // A sign-in gets this tab its own slot, so it doesn't replace a sign-in in another tab.
      startNewSessionSlot();
      const result = await authApi.login(email.trim(), password);

      if ('mfaSetupRequired' in result) {
        navigate('/mfa/setup', { state: { mfaPendingToken: result.mfaPendingToken } });
        return;
      }
      if ('mfaRequired' in result) {
        navigate('/mfa/verify', {
          state: { mfaPendingToken: result.mfaPendingToken, mfaMethod: result.mfaMethod },
        });
        return;
      }

      setSession(result.accessToken, result.user);
      navigate('/');
    } catch (err) {
      const response = (err as { response?: { status?: number; data?: { message?: string } } }).response;
      // Only a 401 means the credentials were wrong; anything else without a message is an outage.
      setError(
        response?.data?.message ??
          (response?.status === 401
            ? 'Invalid email or password'
            : 'The portal server is not responding. Please try again in a few minutes.'),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      panelLabel="Why partners book with Parakkat"
      panel={
        <>
          <div className="flex flex-wrap gap-2">
            {['Enterprise property bookings', 'Verified partners'].map((chip) => (
              <span key={chip} className={panelChipClass}>
                {chip}
              </span>
            ))}
          </div>
          <figure aria-live="polite" className={panelCardClass}>
            <blockquote key={slide} className="animate-fade-in text-2xl font-medium leading-snug">
              {highlight.quote}
            </blockquote>
            <figcaption className="mt-6">
              <div className="text-base font-medium">{highlight.title}</div>
              <div className="text-sm text-[#151515]/70">{highlight.detail}</div>
            </figcaption>
          </figure>
        </>
      }
      notch={
        <>
          <button type="button" onClick={() => step(-1)} aria-label="Previous highlight" className={`${secondaryButtonClass} w-12 !px-0`}>
            <PiArrowLeftLight className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => step(1)} aria-label="Next highlight" className={`${secondaryButtonClass} w-12 !px-0`}>
            <PiArrowRightLight className="h-4 w-4" />
          </button>
        </>
      }
    >
      <div className="w-full max-w-sm lg:mx-auto">
        <Brand />

        <h1 className="text-[#0f172a] dark:text-white">Sign in to your account</h1>
        <p className={`mt-2 text-sm leading-relaxed sm:text-base ${mutedTextClass}`}>
          Access wholesale property rates, manage your bookings and keep your agency’s terms in one place.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4 sm:mt-7">
          <div className="space-y-1.5">
            <label htmlFor="email" className={labelClass}>
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              placeholder="Your email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="password" className={labelClass}>
              Password
            </label>
            <div className="relative">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                placeholder="Your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${inputClass} pr-11`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-[#94a3b8] transition-colors hover:text-[#1e293b] dark:text-[#64748b] dark:hover:text-[#e2e8f0]"
              >
                {showPassword ? <PiEyeSlashLight className="h-4 w-4" /> : <PiEyeLight className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <AlertMessage title="Couldn’t sign you in" message={error} onClose={() => setError(null)} />

          <button type="submit" disabled={submitting} className={`${primaryButtonClass} w-full`}>
            {submitting && <Spinner />}
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <div className="my-6 flex items-center gap-3 text-xs font-medium uppercase tracking-wider text-[#94a3b8] dark:text-[#64748b]">
          <span className="h-px flex-1 bg-[#e2e8f0] dark:bg-[#1e293b]" />
          New partner? Register as
          <span className="h-px flex-1 bg-[#e2e8f0] dark:bg-[#1e293b]" />
        </div>

        <div className="grid grid-cols-2 gap-2 sm:gap-3">
          <Link to="/onboarding/register?type=agency" className={`${secondaryButtonClass} whitespace-nowrap !px-2 !text-[13px] sm:!text-sm`}>
            <PiBriefcaseLight className="h-4 w-4 text-[#64748b] dark:text-[#94a3b8]" />
            Agency
          </Link>
          <Link to="/onboarding/register?type=independent" className={`${secondaryButtonClass} whitespace-nowrap !px-2 !text-[13px] sm:!text-sm`}>
            <PiUserLight className="h-4 w-4 text-[#64748b] dark:text-[#94a3b8]" />
            Independent agent
          </Link>
        </div>

        <div className="my-6 flex items-center gap-3 text-xs font-medium uppercase tracking-wider text-[#94a3b8] dark:text-[#64748b]">
          <span className="h-px flex-1 bg-[#e2e8f0] dark:bg-[#1e293b]" />
          Already applied?
          <span className="h-px flex-1 bg-[#e2e8f0] dark:bg-[#1e293b]" />
        </div>

        <Link to="/onboarding/status?check=1" className={`${secondaryButtonClass} whitespace-nowrap !text-sm`}>
          <PiMagnifyingGlassLight className="h-4 w-4 text-[#64748b] dark:text-[#94a3b8]" />
          Check application status
        </Link>
      </div>
    </AuthShell>
  );
}
