import { useEffect, useState } from 'react';
import { PiCheckBold, PiDownloadSimpleBold } from 'react-icons/pi';
import { Link, useNavigate } from '../lib/router';
import * as onboardingApi from '../api/onboarding.api';
import { loadResumeSession } from '../store/onboardingSession';
import { AuthShell, mutedTextClass, panelCardClass, primaryButtonClass, secondaryButtonClass } from '../auth/AuthLayout';
import type { Application, LifecycleState } from '../types/onboarding';

const STATE_COPY: Record<LifecycleState, { status: string; title: string; description: string }> = {
  DRAFT: { status: 'Not submitted', title: 'Your registration is not sent yet', description: 'Finish the form to send it to our team.' },
  VERIFICATION: {
    status: 'Received',
    title: 'We have your registration',
    description: 'Our sales team will check your details and call you soon.',
  },
  REVIEW: { status: 'Being checked', title: 'Your details are being checked', description: 'Our team may call you to confirm a few things.' },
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

export function ApplicationStatusPage() {
  const navigate = useNavigate();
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
    const session = loadResumeSession();
    if (!session) {
      navigate('/onboarding/resume');
      return;
    }
    onboardingApi
      .getDraft(session.applicationId, session.resumeToken)
      .then((res) => setApplication(res.application))
      .catch(() => setError('We could not load your application. Please try again'));
  }, [navigate]);

  const state = application?.lifecycleState;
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
  if (error) {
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
    const copy = STATE_COPY[state];
    const number = applicationNumber(application.id);
    body = (
      <>
        <span className={`text-sm font-medium ${mutedTextClass}`}>{application.legalName ?? 'Partner registration'}</span>
        <h1 className="mt-2 text-4xl font-medium leading-tight text-[#0f172a] dark:text-white">{copy.title}</h1>
        <p className={`mt-3 max-w-md text-lg ${mutedTextClass}`}>{copy.description}</p>

        {/* Reads like a reservation slip: one hairline box, label on the left, value on the right. */}
        <dl className="mt-8 divide-y divide-[#e2e8f0] rounded-xl border border-[#e2e8f0] dark:divide-[#1e293b] dark:border-[#1e293b]">
          <div className="flex items-center justify-between gap-4 px-5 py-4">
            <dt className={`text-sm ${mutedTextClass}`}>Application number</dt>
            <dd className="flex items-center gap-3">
              <span className="text-xl font-semibold tabular-nums tracking-wide text-[#0f172a] dark:text-white">{number}</span>
              <button
                type="button"
                onClick={() => copyNumber(number)}
                className="rounded-md border border-[#e2e8f0] px-2 py-1 text-xs font-medium text-[#475569] transition-colors hover:bg-[#f1f5f9] dark:border-[#334155] dark:text-[#cbd5e1] dark:hover:bg-[#1e293b]"
              >
                {copied ? 'Copied' : 'Copy'}
              </button>
            </dd>
          </div>
          {application.submittedAt && (
            <div className="flex items-center justify-between gap-4 px-5 py-4">
              <dt className={`text-sm ${mutedTextClass}`}>Submitted</dt>
              <dd className="text-base tabular-nums text-[#0f172a] dark:text-white">
                {new Date(application.submittedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
              </dd>
            </div>
          )}
          <div className="flex items-center justify-between gap-4 px-5 py-4">
            <dt className={`text-sm ${mutedTextClass}`}>Status</dt>
            <dd className="text-base font-medium text-[#0f172a] dark:text-white">{copy.status}</dd>
          </div>
        </dl>
        <p className={`mt-3 text-sm ${mutedTextClass}`}>Keep this number. Our team will ask for it when they call</p>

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
