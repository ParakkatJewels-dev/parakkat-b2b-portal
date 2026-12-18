import { type FormEvent, useState } from 'react';
import { PiArrowLeftLight, PiFileTextLight, PiKeyLight, PiLockLight } from 'react-icons/pi';
import { Link, useNavigate } from '../lib/router';
import * as onboardingApi from '../api/onboarding.api';
import { saveResumeSession } from '../store/onboardingSession';
import {
  AuthShell,
  Spinner,
  inputClass,
  labelClass,
  linkClass,
  mutedTextClass,
  panelCardClass,
  panelChipClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../auth/AuthLayout';
import { AlertMessage } from '../components/ui/AlertMessage';

export function ResumePage() {
  const navigate = useNavigate();
  const [applicationId, setApplicationId] = useState('');
  const [resumeToken, setResumeToken] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await onboardingApi.getDraft(applicationId.trim(), resumeToken.trim());
      saveResumeSession({ applicationId: applicationId.trim(), resumeToken: resumeToken.trim() });
      navigate(res.application.lifecycleState === 'DRAFT' ? '/onboarding/register' : '/onboarding/status');
    } catch {
      setError('Could not find an application with that reference and token');
    } finally {
      setBusy(false);
    }
  }

  const panel = (
    <>
      <div className="flex">
        <span className={panelChipClass}>Resume Workspace Session</span>
      </div>

      <div className={panelCardClass}>
        <h2 className="text-2xl font-medium leading-snug">Pick up right where you left your draft application.</h2>
        <p className="mt-3 text-sm leading-relaxed text-[#151515]/70">
          Your registration progress is secured. Simply supply the unique application ID and token code to resume
          files upload or details entry.
        </p>

        <div className="mt-5 flex items-start gap-3 rounded-xl bg-white/50 p-4">
          <PiLockLight className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <h4 className="text-sm font-medium">Encrypted Token Access</h4>
            <p className="mt-0.5 text-xs leading-relaxed text-[#151515]/70">
              Your draft sessions are private and scoped, allowing you to load inputs securely from any device.
            </p>
          </div>
        </div>
      </div>

      <p className="px-1 text-xs text-[#151515]/60">&copy; {new Date().getFullYear()} Parakkat Resorts. Safe & Verified.</p>
    </>
  );

  return (
    <AuthShell
      panelLabel="Resume workspace session"
      panel={panel}
      notch={
        <Link to="/login" className={secondaryButtonClass}>
          <PiArrowLeftLight className="h-4 w-4" />
          Back to login
        </Link>
      }
    >
      <div className="w-full max-w-md animate-fade-up lg:mx-auto">
        {/* Top form navigation */}
        <div className="flex items-center justify-between gap-4 border-b border-[#e2e8f0] pb-4 dark:border-[#1e293b]">
          <span className={`text-xs font-semibold uppercase tracking-widest ${mutedTextClass}`}>Resume Portal</span>
          <Link to="/login" className={`text-xs ${linkClass}`}>
            ← Back to login
          </Link>
        </div>

        {/* Header */}
        <h1 className="mt-6 text-3xl font-bold text-[#0f172a] dark:text-white">Resume Application</h1>
        <p className={`mt-2 text-sm ${mutedTextClass}`}>Provide reference credentials to retrieve your draft workspace</p>

        <form onSubmit={handleSubmit} className="mt-7 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="applicationId" className={labelClass}>
              Application Reference ID
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-[#94a3b8] dark:text-[#64748b]">
                <PiFileTextLight className="h-4 w-4" />
              </span>
              <input
                id="applicationId"
                type="text"
                required
                placeholder="e.g. 550e8400-e29b-41d4-a716-446655440000"
                value={applicationId}
                onChange={(e) => setApplicationId(e.target.value)}
                className={`${inputClass} pl-10`}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="resumeToken" className={labelClass}>
              Resume Token
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-[#94a3b8] dark:text-[#64748b]">
                <PiKeyLight className="h-4 w-4" />
              </span>
              <input
                id="resumeToken"
                type="password"
                required
                placeholder="e.g. key_62c72b..."
                value={resumeToken}
                onChange={(e) => setResumeToken(e.target.value)}
                className={`${inputClass} pl-10`}
              />
            </div>
          </div>

          <AlertMessage message={error} onClose={() => setError(null)} />

          <button type="submit" disabled={busy} className={`${primaryButtonClass} w-full`}>
            {busy && <Spinner />}
            {busy ? 'Resuming…' : 'Resume Application Workspace'}
          </button>
        </form>

        {/* Registration info panel */}
        <div className="mt-6 rounded-2xl border border-[#e2e8f0] p-5 text-center dark:border-[#1e293b]">
          <h5 className={`text-xs font-semibold uppercase tracking-wider ${mutedTextClass}`}>Become a Booking Partner</h5>
          <p className={`mt-2 text-xs leading-relaxed ${mutedTextClass}`}>
            Start a fresh application if you do not have saved reference keys.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <Link to="/onboarding/register?type=agency" className={`${secondaryButtonClass} h-9 !px-3 text-xs`}>
              Agency Registration
            </Link>
            <Link to="/onboarding/register?type=independent" className={`${secondaryButtonClass} h-9 !px-3 text-xs`}>
              Independent Agent
            </Link>
          </div>
        </div>
      </div>
    </AuthShell>
  );
}
