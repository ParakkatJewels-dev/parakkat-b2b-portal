import { useEffect, useState } from 'react';
import {
  PiCheckBold,
  PiCopySimpleLight,
  PiDownloadSimpleBold,
  PiEnvelopeSimpleLight,
  PiPhoneCallLight,
  PiSealCheckLight,
} from 'react-icons/pi';
import { Link, useSearchParams } from '../lib/router';
import * as onboardingApi from '../api/onboarding.api';
import { loadResumeSession } from '../store/onboardingSession';
import { AuthShell, inputClass, labelClass, mutedTextClass, panelCardClass, primaryButtonClass, secondaryButtonClass } from '../auth/AuthLayout';
import type { Application, LifecycleState } from '../types/onboarding';

const STATE_COPY: Record<LifecycleState, { status: string; title: string; description: string }> = {
  DRAFT: { status: 'Not submitted', title: 'Your registration is not sent yet', description: 'Finish the form to send it to our team.' },
  VERIFICATION: {
    status: 'In review',
    title: 'Your application is under review',
    description: 'Thank you for registering with Parakkat. Our sales team is going through your details and will call you soon.',
  },
  REVIEW: {
    status: 'In review',
    title: 'Your application is under review',
    description: 'Our team is checking your details and may call you to confirm a few things.',
  },
  APPROVED: { status: 'Approved', title: 'You are approved', description: 'We are setting up your rates and partner agreement.' },
  COMMERCIAL_CONFIGURATION: {
    status: 'Agreement on the way',
    title: 'Your agreement is on the way',
    description: 'Sign it when it arrives and your account opens for booking.',
  },
  ACTIVE: { status: 'Active', title: 'Your account is open', description: 'Sign in to see rates and book rooms.' },
  REJECTED: { status: 'Not approved', title: 'We could not approve this registration', description: 'Our team will contact you with the reason.' },
  SUSPENDED: { status: 'Paused', title: 'Your account is paused', description: 'Please contact our team to reopen it.' },
};

/** The applicant's journey, shown in the yellow panel like the registration steps. */
const STEPS = [
  { title: 'Submitted', hint: 'Your details reached us' },
  { title: 'Sales check', hint: 'We verify your business' },
  { title: 'Approval', hint: 'Rates and agreement' },
  { title: 'Account active', hint: 'Sign in and book' },
];
const STEP_OF: Record<LifecycleState, number> = {
  DRAFT: 0,
  VERIFICATION: 1,
  REVIEW: 1,
  APPROVED: 2,
  COMMERCIAL_CONFIGURATION: 2,
  ACTIVE: 4,
  REJECTED: 1,
  SUSPENDED: 4,
};

/** A short number people can read out on the phone: PKT- and the first 8 characters of the reference. */
const applicationNumber = (id: string) => `PKT-${id.slice(0, 8).toUpperCase()}`;

type Tone = 'review' | 'progress' | 'good' | 'bad' | 'neutral';
const TONE_OF: Record<LifecycleState, Tone> = {
  DRAFT: 'neutral',
  VERIFICATION: 'review',
  REVIEW: 'review',
  APPROVED: 'progress',
  COMMERCIAL_CONFIGURATION: 'progress',
  ACTIVE: 'good',
  REJECTED: 'bad',
  SUSPENDED: 'neutral',
};
const CHIP: Record<Tone, string> = {
  review: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300',
  progress: 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-500/40 dark:bg-sky-500/10 dark:text-sky-300',
  good: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300',
  bad: 'border-red-300 bg-red-50 text-red-700 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300',
  neutral: 'border-slate-300 bg-slate-50 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300',
};
const DOT: Record<Tone, string> = {
  review: 'bg-amber-500',
  progress: 'bg-sky-500',
  good: 'bg-emerald-500',
  bad: 'bg-red-500',
  neutral: 'bg-slate-400',
};

/** What the applicant can expect while the team reviews the registration. */
const NEXT_STEPS = [
  { icon: PiPhoneCallLight, title: 'A call from our sales team', hint: 'To confirm your details. Keep your application number handy.' },
  { icon: PiSealCheckLight, title: 'Business verification', hint: 'We check your GSTIN, PAN and documents.' },
  { icon: PiEnvelopeSimpleLight, title: 'Your sign-in details by email', hint: 'Sent to your registered email once you are approved.' },
];

function StatusResult({
  state,
  legalName,
  number,
  submittedAt,
  onCopy,
  copied,
}: {
  state: LifecycleState;
  legalName: string | null | undefined;
  number: string;
  submittedAt: string | null | undefined;
  onCopy?: () => void;
  copied?: boolean;
}) {
  const copy = STATE_COPY[state];
  const tone = TONE_OF[state];
  const inReview = tone === 'review';
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-semibold ${CHIP[tone]}`}>
          <span className="relative flex h-2 w-2">
            {inReview && <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${DOT[tone]}`} />}
            <span className={`relative inline-flex h-2 w-2 rounded-full ${DOT[tone]}`} />
          </span>
          {copy.status}
        </span>
        {legalName && <span className={`text-base font-medium ${mutedTextClass}`}>{legalName}</span>}
      </div>
      <h1 className="mt-5 text-4xl font-medium leading-tight tracking-tight text-[#0f172a] dark:text-white">{copy.title}</h1>
      <p className={`mt-3 max-w-lg text-lg leading-relaxed ${mutedTextClass}`}>{copy.description}</p>

      {/* Reads like a reservation slip: the number on top, then the facts in two columns. */}
      <div className="mt-8 overflow-hidden rounded-2xl border border-[#e2e8f0] dark:border-[#1e293b]">
        <div className="flex items-center justify-between gap-4 bg-[#f8fafc] px-6 py-5 dark:bg-[#0f172a]">
          <div>
            <span className={`block text-xs font-semibold uppercase tracking-[0.14em] ${mutedTextClass}`}>Application number</span>
            <span className="mt-1 block text-2xl font-semibold tabular-nums tracking-wider text-[#0f172a] dark:text-white">{number}</span>
          </div>
          {onCopy && (
            <button
              type="button"
              onClick={onCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#e2e8f0] bg-white px-3 py-1.5 text-sm font-medium text-[#475569] transition-colors hover:bg-[#f1f5f9] dark:border-[#334155] dark:bg-transparent dark:text-[#cbd5e1] dark:hover:bg-[#1e293b]"
            >
              {copied ? <PiCheckBold aria-hidden className="h-4 w-4" /> : <PiCopySimpleLight aria-hidden className="h-4 w-4" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          )}
        </div>
        <dl className="grid grid-cols-2 divide-x divide-[#e2e8f0] border-t border-[#e2e8f0] dark:divide-[#1e293b] dark:border-[#1e293b]">
          <div className="px-6 py-4">
            <dt className={`text-xs font-semibold uppercase tracking-[0.14em] ${mutedTextClass}`}>Submitted</dt>
            <dd className="mt-1 text-base font-medium tabular-nums text-[#0f172a] dark:text-white">
              {submittedAt ? new Date(submittedAt).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '—'}
            </dd>
            {submittedAt && (
              <dd className={`text-sm tabular-nums ${mutedTextClass}`}>
                {new Date(submittedAt).toLocaleTimeString('en-IN', { timeStyle: 'short' })}
              </dd>
            )}
          </div>
          <div className="px-6 py-4">
            <dt className={`text-xs font-semibold uppercase tracking-[0.14em] ${mutedTextClass}`}>Status</dt>
            <dd className="mt-1 text-base font-medium text-[#0f172a] dark:text-white">{copy.status}</dd>
          </div>
        </dl>
      </div>

      {inReview && (
        <div className="mt-8">
          <h2 className={`text-xs font-semibold uppercase tracking-[0.14em] ${mutedTextClass}`}>What happens next</h2>
          <ol className="mt-4 space-y-4">
            {NEXT_STEPS.map(({ icon: Icon, title, hint }) => (
              <li key={title} className="flex items-start gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#e2e8f0] text-[#0f172a] dark:border-[#334155] dark:text-white">
                  <Icon aria-hidden className="h-5 w-5" />
                </span>
                <span className="pt-0.5">
                  <span className="block text-base font-semibold text-[#0f172a] dark:text-white">{title}</span>
                  <span className={`block text-sm ${mutedTextClass}`}>{hint}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </>
  );
}

export function ApplicationStatusPage() {
  const [params] = useSearchParams();
  // Right after submitting, the saved session shows that application. From the sign-in page's link
  // (?check=1), or with no session, the applicant looks it up by number and email or mobile instead.
  const [checking, setChecking] = useState(() => params.get('check') === '1' || !loadResumeSession());
  const [lookupNumber, setLookupNumber] = useState('');
  const [lookupContact, setLookupContact] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [looked, setLooked] = useState<onboardingApi.StatusLookup | null>(null);
  const [application, setApplication] = useState<Application | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  async function downloadCopy(number: string) {
    const session = loadResumeSession();
    if (!session) return;
    setDownloadError(null);
    setDownloading(true);
    try {
      await onboardingApi.downloadSummary(session.applicationId, session.resumeToken, `${number}.pdf`);
    } catch {
      setDownloadError('The download did not work. Please try again');
    } finally {
      setDownloading(false);
    }
  }

  useEffect(() => {
    if (checking) return;
    const session = loadResumeSession();
    if (!session) return;
    onboardingApi
      .getDraft(session.applicationId, session.resumeToken)
      .then((res) => setApplication(res.application))
      .catch(() => setError('We could not load your application. Please try again'));
  }, [checking]);

  async function lookUp(e: React.FormEvent) {
    e.preventDefault();
    setLookupError(null);
    setLookupBusy(true);
    try {
      setLooked(await onboardingApi.lookupStatus(lookupNumber.trim(), lookupContact.trim()));
    } catch (err) {
      setLookupError(
        (err as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'We could not check right now. Please try again',
      );
    } finally {
      setLookupBusy(false);
    }
  }

  const state = checking ? looked?.lifecycleState : application?.lifecycleState;
  const current = state ? STEP_OF[state] : 0;

  const panel = (
    <div className={panelCardClass}>
      <h2 className="text-2xl font-bold">Your application</h2>
      <div className="mt-5 space-y-4">
        {STEPS.map((step, i) => {
          const done = i < current;
          const active = i === current && state !== 'REJECTED';
          return (
            <div key={step.title} className="flex items-start gap-3">
              <span
                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-sm ${
                  done
                    ? 'border-[#151515] bg-[#151515] text-[#eef36b]'
                    : active
                      ? 'border-[#151515] text-[#151515] ring-4 ring-black/10'
                      : 'border-black/30 text-[#151515]/60'
                }`}
              >
                {done ? <PiCheckBold className="h-3 w-3" /> : i + 1}
              </span>
              <span>
                <span className={`block text-lg font-semibold ${done || active ? 'text-[#151515]' : 'text-[#151515]/60'}`}>{step.title}</span>
                <span className="block text-sm font-medium text-[#151515]/70">{step.hint}</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );

  function copyNumber(number: string) {
    void navigator.clipboard?.writeText(number).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  let body: React.ReactNode;
  if (checking && !looked) {
    body = (
      <form onSubmit={lookUp}>
        <h1 className="text-4xl font-medium leading-tight text-[#0f172a] dark:text-white">Check your application</h1>
        <p className={`mt-3 max-w-md text-lg ${mutedTextClass}`}>Enter your application number and the email or mobile you registered with.</p>
        <div className="mt-8 space-y-5">
          <label className="block">
            <span className={labelClass}>Application number</span>
            <input
              value={lookupNumber}
              onChange={(e) => setLookupNumber(e.target.value.toUpperCase())}
              placeholder="PKT-XXXXXXXX"
              autoComplete="off"
              spellCheck={false}
              className={`${inputClass} mt-2 tracking-wide`}
            />
          </label>
          <label className="block">
            <span className={labelClass}>Registered email or mobile</span>
            <input
              value={lookupContact}
              onChange={(e) => setLookupContact(e.target.value)}
              placeholder="you@agency.com or 98765 43210"
              autoComplete="off"
              className={`${inputClass} mt-2`}
            />
          </label>
        </div>
        {lookupError && <p role="alert" className="mt-4 text-sm font-semibold text-red-600 dark:text-red-400">{lookupError}</p>}
        <div className="mt-8 flex flex-wrap gap-3">
          <button type="submit" disabled={lookupBusy || !lookupNumber.trim() || lookupContact.trim().length < 3} className={`${primaryButtonClass} !w-auto px-8`}>
            {lookupBusy ? 'Checking…' : 'Check status'}
          </button>
          <Link to="/login" className={`${secondaryButtonClass} !w-auto px-6`}>Back to sign in</Link>
        </div>
      </form>
    );
  } else if (checking && looked && state) {
    body = (
      <>
        <StatusResult state={state} legalName={looked.legalName} number={looked.number} submittedAt={looked.submittedAt} />
        <div className="mt-8 flex flex-wrap gap-3">
          <button type="button" onClick={() => { setLooked(null); setChecking(true); }} className={`${secondaryButtonClass} !w-auto px-6`}>
            Check another
          </button>
          <Link to="/login" className={`${primaryButtonClass} !w-auto px-8`}>Go to sign in</Link>
        </div>
      </>
    );
  } else if (error) {
    body = (
      <>
        <p className="text-base text-red-600 dark:text-red-400">{error}</p>
        <Link to="/onboarding/resume" className="mt-4 inline-block font-semibold underline underline-offset-4">
          Try again
        </Link>
      </>
    );
  } else if (!application || !state) {
    body = <p className={`text-base ${mutedTextClass}`}>Loading your application…</p>;
  } else {
    const number = applicationNumber(application.id);
    body = (
      <>
        <StatusResult
          state={state}
          legalName={application.legalName}
          number={number}
          submittedAt={application.submittedAt}
          onCopy={() => copyNumber(number)}
          copied={copied}
        />

        <div className="mt-8 flex flex-wrap gap-3">
          {state !== 'DRAFT' && (
            <button type="button" onClick={() => void downloadCopy(number)} disabled={downloading} className={`${secondaryButtonClass} !w-auto gap-2 px-6`}>
              <PiDownloadSimpleBold aria-hidden className="h-4 w-4" />
              {downloading ? 'Preparing…' : 'Download copy (PDF)'}
            </button>
          )}
          {state === 'DRAFT' ? (
            <Link to="/onboarding/register" className={`${primaryButtonClass} !w-auto px-8`}>
              Continue registration
            </Link>
          ) : (
            <Link to="/login" className={`${primaryButtonClass} !w-auto px-8`}>
              Go to sign in
            </Link>
          )}
        </div>
        {downloadError && <p role="alert" className="mt-3 text-sm font-semibold text-red-600 dark:text-red-400">{downloadError}</p>}
      </>
    );
  }

  return (
    <AuthShell panelLabel="Application progress" panel={panel} wide>
      <div className="mx-auto w-full max-w-xl">{body}</div>
    </AuthShell>
  );
}
