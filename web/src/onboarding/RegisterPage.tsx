import { type FormEvent, useEffect, useState } from 'react';
import { PiArrowDownBold, PiCheckBold, PiArrowLeftLight, PiArrowRightLight, PiCheckLight, PiFileTextLight } from 'react-icons/pi';
import { Link, useNavigate } from '../lib/router';
import * as onboardingApi from '../api/onboarding.api';
import {
  clearResumeSession,
  loadResumeSession,
  saveResumeSession,
} from '../store/onboardingSession';
import type { BusinessType, ContactChannel, DocType, DocumentSummary, DraftFields, Potential, PriceSegment, Segment } from '../types/onboarding';
import {
  AuthShell,
  Spinner,
  inputClass as authInputClass,
  labelClass as authLabelClass,
  linkClass,
  mutedTextClass,
  panelCardClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../auth/AuthLayout';
import { AlertMessage } from '../components/ui/AlertMessage';
import { CountryPicker } from '../shared/CountryPicker';
import { PhoneInput } from '../shared/PhoneInput';
import { countryByName } from '../shared/countries';
import { keepCaret } from '../shared/keepCaret';
import {
  INDIAN_STATES,
  acceptTyping,
  formatProblem,
  isIndianAddress,
  normaliseField,
  normaliseFields,
  panFromGstin,
  type TextField,
} from './validation';

interface FieldDef {
  name: TextField;
  label: string;
  placeholder?: string;
  type?: string;
  optional?: boolean;
  /** Phones show the number keypad. */
  digits?: boolean;
}

interface StepDef {
  num: number;
  title: string;
  fields: FieldDef[];
}

const STEPS: StepDef[] = [
  {
    num: 1,
    title: 'Agency & Contact',
    fields: [
      { name: 'legalName', label: 'Legal business name', placeholder: 'As on your business papers' },
      { name: 'tradeName', label: 'Trade name', optional: true, placeholder: 'If different from the legal name' },
      { name: 'businessType', label: 'Business type' },
      { name: 'repName', label: 'Owner / authorised contact', placeholder: 'Full name' },
      { name: 'repDesignation', label: 'Designation', optional: true, placeholder: 'e.g. Director' },
      { name: 'repMobile', label: 'Mobile' },
      { name: 'whatsappNumber', label: 'WhatsApp', optional: true },
      { name: 'businessContactEmail', label: 'Email', type: 'email', placeholder: 'contact@yourcompany.com' },
    ],
  },
  {
    num: 2,
    title: 'Address & Profile',
    fields: [
      { name: 'addressLine1', label: 'Address line 1', placeholder: 'Building, street' },
      { name: 'addressLine2', label: 'Address line 2', optional: true, placeholder: 'Area, landmark' },
      { name: 'city', label: 'City', placeholder: 'e.g. Kochi' },
      { name: 'state', label: 'State', placeholder: 'e.g. Kerala' },
      { name: 'postalCode', label: 'Postal code', placeholder: '6-digit PIN code', digits: true },
      { name: 'country', label: 'Country' },
      { name: 'website', label: 'Website', optional: true, placeholder: 'www.example.com' },
      { name: 'socialProfile', label: 'Social media page', optional: true, placeholder: 'Instagram or Facebook link' },
      { name: 'googleProfile', label: 'Google Business profile', optional: true, placeholder: 'Link or business name' },
      { name: 'branches', label: 'Branches', optional: true, placeholder: 'How many, and where' },
    ],
  },
  {
    num: 3,
    title: 'Business Potential',
    fields: [],
  },
  {
    num: 4,
    title: 'Proofs & Submit',
    fields: [
      { name: 'gstin', label: 'GSTIN', optional: true, placeholder: '22AAAAA0000A1Z5' },
      { name: 'pan', label: 'Business PAN', optional: true, placeholder: 'AAAAA0000A' },
      { name: 'referralSource', label: 'How did you hear about Parakkat?', optional: true, placeholder: 'e.g. a friend, Instagram, our sales team' },
      { name: 'preferredLanguage', label: 'Preferred language', optional: true, placeholder: 'e.g. English, Malayalam, Hindi' },
      { name: 'preferredChannel', label: 'Best way to reach you', optional: true },
    ],
  },
];

const STEP_HINTS: Record<number, string> = {
  1: 'Who you are · about 2 minutes',
  2: 'Where you are and where to find you',
  3: 'Your bookings, markets and guests',
  4: 'Business proof, preferences & submit',
};

const BUSINESS_TYPES: { value: BusinessType; label: string }[] = [
  { value: 'PROPRIETOR', label: 'Proprietor' },
  { value: 'PARTNERSHIP', label: 'Partnership' },
  { value: 'COMPANY', label: 'Company' },
  { value: 'FREELANCER', label: 'Freelancer' },
  { value: 'OTHER', label: 'Other' },
];

const CHANNELS: { value: ContactChannel; label: string }[] = [
  { value: 'WHATSAPP', label: 'WhatsApp' },
  { value: 'PHONE', label: 'Phone call' },
  { value: 'EMAIL', label: 'Email' },
];

const SEGMENTS: { value: Segment; label: string; hint: string }[] = [
  { value: 'FIT', label: 'FIT', hint: 'Independent travellers' },
  { value: 'FAMILY', label: 'Families', hint: 'With children or elders' },
  { value: 'COUPLES', label: 'Couples', hint: 'Honeymoon and getaways' },
  { value: 'GROUPS', label: 'Groups', hint: 'Friends, tours, clubs' },
  { value: 'CORPORATE_MICE', label: 'Corporate / MICE', hint: 'Meetings and events' },
];

const PRICE_SEGMENTS: { value: PriceSegment; label: string; hint: string }[] = [
  { value: 'BUDGET', label: 'Budget', hint: 'Value stays' },
  { value: 'PREMIUM', label: 'Premium', hint: 'Comfort and views' },
  { value: 'LUXURY', label: 'Luxury', hint: 'Villas and suites' },
];

/** Number boxes of the business-potential step. */
const POTENTIAL_NUMBERS: { key: 'monthlyBookings' | 'munnarRoomNights' | 'keralaPackages' | 'averageBookingValue' | 'expectedRoomNights'; label: string; hint?: string }[] = [
  { key: 'monthlyBookings', label: 'Bookings a month' },
  { key: 'munnarRoomNights', label: 'Munnar room nights a month' },
  { key: 'keralaPackages', label: 'Kerala tour packages a month' },
  { key: 'averageBookingValue', label: 'Average booking value (₹)' },
  { key: 'expectedRoomNights', label: 'Expected Parakkat room nights a month', hint: 'A target, not a commitment' },
];

const DOC_TYPES: { value: DocType; label: string }[] = [
  { value: 'REGISTRATION_PROOF', label: 'Registration proof' },
  { value: 'ADDRESS_PROOF', label: 'Address proof' },
  { value: 'OTHER', label: 'Other document' },
];

/** Small uppercase heading used for the sections of the form. */
// Larger type than the shared sign-in form, for this long registration form only.
const inputClass = authInputClass.replace('text-sm', 'text-base');
const labelClass = authLabelClass.replace('font-medium', 'font-semibold');
/** Marks a field as mandatory (red asterisk) or optional, so every input says which it is. */
function FieldMark({ optional = false }: { optional?: boolean }) {
  return optional ? (
    <span className={`font-normal ${mutedTextClass}`}> (optional)</span>
  ) : (
    <span className="ml-0.5 text-red-600 dark:text-red-400" aria-label="required" title="Required">
      *
    </span>
  );
}

/** The business type asked for in the link: ?type=independent starts as a freelancer. */
function linkedBusinessType(): BusinessType | undefined {
  return new URLSearchParams(window.location.search).get('type') === 'independent' ? 'FREELANCER' : undefined;
}

/** A freelancer is an independent agent: no GST checks are run for one. */
function withBusinessType(fields: DraftFields, businessType: BusinessType | ''): DraftFields {
  return { ...fields, businessType, isIndependent: businessType === 'FREELANCER' };
}

/** Outside India the state is typed in, and the postal code is optional as some countries have none. */
function forCountry(field: FieldDef, fields: DraftFields): FieldDef {
  if (isIndianAddress(fields)) return field;
  if (field.name === 'state') return { ...field, label: 'State / region', placeholder: 'e.g. Dubai' };
  if (field.name === 'postalCode') return { ...field, optional: true, digits: false, placeholder: 'If your country uses one' };
  return field;
}

/** Why a field can't be accepted yet (blank or badly formatted), or null when it is fine. */
function problemWith(listed: FieldDef, fields: DraftFields): string | null {
  const field = forCountry(listed, fields);
  if (!fields[field.name]?.trim()) return field.optional ? null : `${field.label} is required`;
  return formatProblem(field.name, fields);
}

const sectionHeadingClass = 'text-sm font-semibold uppercase tracking-wider text-[#151515] dark:text-[#eef36b]';
/** Bordered section of the form. */
const sectionClass = 'rounded-2xl border border-[#e2e8f0] p-5 dark:border-[#1e293b]';

export function RegisterPage() {
  const navigate = useNavigate();
  const [currentStep, setCurrentStep] = useState(1);
  const [fields, setFields] = useState<DraftFields>(() =>
    withBusinessType({ country: 'India', potential: {} }, linkedBusinessType() ?? ''),
  );
  const [session, setSession] = useState(() => loadResumeSession());
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Fields whose problem may be shown: ones the person has left, or tried to go past.
  const [checked, setChecked] = useState<ReadonlySet<TextField>>(new Set());
  // True while part of the form is still below the screen, so the "more below" cue can say so.
  const [moreBelow, setMoreBelow] = useState(false);

  useEffect(() => {
    const measure = () => {
      const doc = document.documentElement;
      setMoreBelow(window.scrollY + window.innerHeight < doc.scrollHeight - 24);
    };
    measure();
    window.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    // The page grows and shrinks as steps change and error messages appear.
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    return () => {
      window.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!session) return;
    onboardingApi
      .getDraft(session.applicationId, session.resumeToken)
      .then((res) => {
        if (res.application.lifecycleState !== 'DRAFT') {
          navigate('/onboarding/status');
          return;
        }
        const { id: _id, lifecycleState: _s, submittedAt: _sub, ...rest } = res.application;
        void _id;
        void _s;
        void _sub;
        // Only take the fields the draft actually has; empty ones come back as null and would
        // replace the form's blank strings with values the save request cannot send.
        const filled = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== null));
        setFields((prev) => {
          const saved = normaliseFields({ ...prev, ...filled });
          return withBusinessType({ ...saved, potential: saved.potential ?? {} }, saved.businessType || linkedBusinessType() || '');
        });
        return onboardingApi.listDocuments(session.applicationId, session.resumeToken);
      })
      .then((res) => res && setDocuments(res.documents))
      .catch(() => {
        clearResumeSession();
        setSession(null);
      });
  }, [session, navigate]);

  // "Same as mobile": WhatsApp follows the mobile number while ticked.
  const [whatsappSame, setWhatsappSame] = useState(false);

  function toggleWhatsappSame(on: boolean) {
    setWhatsappSame(on);
    setFields((prev) => ({ ...prev, whatsappNumber: on ? prev.repMobile ?? '' : '' }));
  }

  function update(name: keyof DraftFields, value: string | boolean | number | undefined) {
    setFields((prev) => ({
      ...prev,
      [name]: value,
      ...(name === 'repMobile' && whatsappSame ? { whatsappNumber: value as string } : {}),
    }));
  }

  function updatePotential(patch: Potential) {
    setFields((prev) => ({ ...prev, potential: { ...prev.potential, ...patch } }));
  }

  function toggleIn<T extends string>(key: 'segments' | 'priceSegments', value: T) {
    setFields((prev) => {
      const list = (prev.potential?.[key] ?? []) as string[];
      const next = list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
      return { ...prev, potential: { ...prev.potential, [key]: next } };
    });
  }

  /** Takes in typing, keeping the cursor in place when some of it was not allowed. */
  function typeInto(name: TextField, input: HTMLInputElement) {
    const accepted = acceptTyping(name, input.value, fields);
    keepCaret(input, input.value, accepted);
    update(name, accepted);
    // A GSTIN has its holder's PAN inside it, so the PAN need not be typed.
    const pan = name === 'gstin' ? panFromGstin(accepted) : undefined;
    if (pan) update('pan', pan);
  }

  function changeCountry(country: string) {
    setFields((prev) => {
      const next = { ...prev, country };
      // An Indian state and PIN code mean nothing elsewhere, and the other way round.
      return isIndianAddress(prev) === isIndianAddress(next) ? next : { ...next, state: '', postalCode: '' };
    });
    setChecked((prev) => new Set([...prev].filter((name) => name !== 'state' && name !== 'postalCode')));
  }

  function showProblems(names: TextField[]) {
    setChecked((prev) => new Set([...prev, ...names]));
  }

  function jumpToStep(stepNum: number) {
    if (stepNum < currentStep || (session && stepNum <= 4)) {
      setCurrentStep(stepNum);
    }
  }

  async function startDraft(): Promise<void> {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await onboardingApi.createDraft(normaliseFields(fields));
      const next = { applicationId: res.applicationId, resumeToken: res.resumeToken };
      saveResumeSession(next);
      setSession(next);
      setNotice('Registration draft saved. You can close this page and continue later in this browser.');
    } catch (err) {
      setError(extractError(err));
    } finally {
      setBusy(false);
    }
  }

  async function goNext(): Promise<void> {
    setError(null);
    setNotice(null);
    const stepFields = STEPS[currentStep - 1].fields;
    const firstProblem = stepFields.find((field) => problemWith(field, fields));
    if (firstProblem) {
      showProblems(stepFields.map((field) => field.name));
      document.getElementById(firstProblem.name)?.focus();
      return;
    }
    if (currentStep === 2 && yearProblem) {
      document.getElementById('yearEstablished')?.focus();
      return;
    }
    setBusy(true);
    try {
      if (!session) {
        const res = await onboardingApi.createDraft(normaliseFields(fields));
        const next = { applicationId: res.applicationId, resumeToken: res.resumeToken };
        saveResumeSession(next);
        setSession(next);
      } else {
        await onboardingApi.updateDraft(session.applicationId, session.resumeToken, normaliseFields(fields));
      }
      setCurrentStep((prev) => Math.min(prev + 1, 4));
    } catch (err) {
      setError(extractError(err));
    } finally {
      setBusy(false);
    }
  }

  function goBack() {
    setCurrentStep((prev) => Math.max(prev - 1, 1));
  }

  // Submitting needs the must-fill fields and the privacy tick. Proof documents help, but are not required:
  // the team asks for them during verification if they are needed (Onboarding SOP §2-3).
  const problemFields = STEPS.flatMap((s) => s.fields).filter((field) => problemWith(field, fields));
  const thisYear = new Date().getFullYear();
  const yearProblem =
    fields.yearEstablished && (fields.yearEstablished < 1900 || fields.yearEstablished > thisYear)
      ? `Enter a year between 1900 and ${thisYear}`
      : null;
  const submitBlocker =
    yearProblem
      ? 'Correct the year established to submit.'
      : problemFields.length > 0
      ? `Fill in or correct ${problemFields.map((f) => f.label).join(', ')} to submit.`
      : !fields.privacyAccepted
        ? 'Accept the privacy notice to submit.'
        : null;

  async function submit(): Promise<void> {
    if (!session || submitBlocker) return;
    setError(null);
    setBusy(true);
    try {
      // Edits are otherwise only saved by "Next Step", which the step list can skip past.
      await onboardingApi.updateDraft(session.applicationId, session.resumeToken, normaliseFields(fields));
      await onboardingApi.submitApplication(session.applicationId, session.resumeToken);
      navigate('/onboarding/status');
    } catch (err) {
      setError(extractError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleUpload(e: FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    if (!session) return;
    const form = e.currentTarget;
    const fileInput = form.elements.namedItem('file') as HTMLInputElement;
    const docTypeInput = form.elements.namedItem('docType') as HTMLSelectElement;
    if (!fileInput.files?.[0]) return;
    setError(null);
    setBusy(true);
    try {
      await onboardingApi.uploadDocument(
        session.applicationId,
        session.resumeToken,
        docTypeInput.value as DocType,
        fileInput.files[0],
      );
      form.reset();
      const res = await onboardingApi.listDocuments(session.applicationId, session.resumeToken);
      setDocuments(res.documents);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setBusy(false);
    }
  }

  const panel = (
    <>
      {/* Form stepper timeline */}
      <div className={panelCardClass}>
        <h2 className="text-2xl font-bold">Partner Onboarding</h2>
        <p className="mt-1 text-base font-medium text-[#151515]/70">
          Follow our simple, completely secure step-by-step registration workspace.
        </p>

        <div className="mt-5 space-y-4">
          {STEPS.map((step) => {
            const isCompleted = step.num < currentStep;
            const isActive = step.num === currentStep;
            return (
              <button
                key={step.num}
                type="button"
                disabled={!isCompleted && !isActive && !session}
                onClick={() => jumpToStep(step.num)}
                className="group flex w-full items-start gap-3 text-left outline-none disabled:cursor-not-allowed"
              >
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-sm transition-colors ${
                    isCompleted
                      ? 'border-[#151515] bg-[#151515] text-[#eef36b]'
                      : isActive
                        ? 'border-[#151515] text-[#151515] ring-4 ring-black/10'
                        : 'border-black/30 text-[#151515]/60'
                  }`}
                >
                  {isCompleted ? <PiCheckLight className="h-3.5 w-3.5" /> : step.num}
                </span>
                <span>
                  <span
                    className={`block text-base font-semibold transition-colors ${
                      isActive || isCompleted ? 'text-[#151515]' : 'text-[#151515]/60'
                    } ${isCompleted ? 'group-hover:underline group-hover:underline-offset-2' : ''}`}
                  >
                    {step.title}
                  </span>
                  <span className="block text-sm font-medium text-[#151515]/70">{STEP_HINTS[step.num]}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <p className="px-1 text-sm text-[#151515]/60">&copy; {new Date().getFullYear()} Parakkat Resorts. Safe & Verified.</p>
    </>
  );

  return (
    <AuthShell
      panelLabel="Partner onboarding progress"
      panel={panel}
      align="start"
      wide
      notch={
        <>
          <button
            type="button"
            onClick={goBack}
            disabled={busy || currentStep === 1}
            aria-label="Previous step"
            className={`${secondaryButtonClass} w-12 !px-0`}
          >
            <PiArrowLeftLight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={goNext}
            disabled={busy || currentStep === STEPS.length}
            aria-label="Next step"
            className={`${secondaryButtonClass} w-12 !px-0`}
          >
            <PiArrowRightLight className="h-4 w-4" />
          </button>
        </>
      }
    >
      <div className="w-full max-w-3xl animate-fade-up lg:mx-auto">
        {/* Top form navigation */}
        <div className="flex items-center justify-between gap-4 border-b border-[#e2e8f0] pb-4 dark:border-[#1e293b]">
          <span className={`text-sm font-semibold uppercase tracking-widest ${mutedTextClass}`}>
            Step {currentStep} of 4
          </span>
          <Link to="/login" className={`text-sm font-semibold ${linkClass}`}>
            ← Already a partner? Sign in
          </Link>
        </div>

        {/* Form header */}
        <h1 className="mt-6 text-[#0f172a] dark:text-white">{STEPS[currentStep - 1].title}</h1>
        <p className={`mt-1 text-base ${mutedTextClass}`}>
          Please provide precise information. Your details are saved each time you go to the next step.
        </p>

        <AlertMessage message={error} onClose={() => setError(null)} />

        <AlertMessage type="success" message={notice} onClose={() => setNotice(null)} />

        <div className="mt-6 space-y-6">
          {/* Fields of the current step */}
          {STEPS[currentStep - 1].fields.length > 0 && (
            <div className={`${sectionClass} space-y-4 animate-fade-in`}>
              <h3 className={sectionHeadingClass}>{STEPS[currentStep - 1].title}</h3>
              <p className={`text-sm ${mutedTextClass}`}>
                Fields marked <span className="text-red-600 dark:text-red-400">*</span> are mandatory; the rest are optional.
              </p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {STEPS[currentStep - 1].fields.map((listed) => {
                  const field = forCountry(listed, fields);
                  const problem = checked.has(field.name) ? problemWith(field, fields) : null;
                  const value = fields[field.name] ?? '';
                  const inputProps = {
                    id: field.name,
                    'aria-invalid': !!problem,
                    'aria-describedby': problem ? `${field.name}-problem` : undefined,
                    className: `${inputClass} ${problem ? '!border-red-500 dark:!border-red-400' : ''}`,
                  };
                  return (
                    // The field in use sits above the ones after it, so an open country list isn't covered.
                    <div key={field.name} className="space-y-1.5 animate-fade-in focus-within:relative focus-within:z-20">
                      <label htmlFor={field.name} className={`block ${labelClass}`}>
                        {field.label}
                        <FieldMark optional={field.optional} />
                      </label>
                      {field.name === 'country' ? (
                        <CountryPicker
                          {...inputProps}
                          label="Country"
                          show="name"
                          value={countryByName(value)}
                          onChange={(country) => changeCountry(country.name)}
                          onClose={() => showProblems(['country'])}
                        />
                      ) : field.name === 'businessType' || field.name === 'preferredChannel' ? (
                        <select
                          {...inputProps}
                          value={value}
                          onChange={(e) =>
                            field.name === 'businessType'
                              ? setFields((prev) => withBusinessType(prev, e.target.value as BusinessType | ''))
                              : update('preferredChannel', e.target.value)
                          }
                          onBlur={() => showProblems([field.name])}
                        >
                          <option value="">Select</option>
                          {(field.name === 'businessType' ? BUSINESS_TYPES : CHANNELS).map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      ) : field.name === 'businessContactPhone' || field.name === 'repMobile' || field.name === 'whatsappNumber' ? (
                        <div
                          className={field.name === 'whatsappNumber' && whatsappSame ? 'pointer-events-none opacity-60' : undefined}
                          aria-disabled={field.name === 'whatsappNumber' && whatsappSame}
                        >
                          <PhoneInput
                            {...inputProps}
                            value={value}
                            onChange={(phone) => update(field.name, phone)}
                            onBlur={() => value && showProblems([field.name])}
                          />
                        </div>
                      ) : field.name === 'state' && isIndianAddress(fields) ? (
                        <select
                          {...inputProps}
                          value={INDIAN_STATES.includes(value) ? value : ''}
                          onChange={(e) => update('state', e.target.value)}
                          onBlur={() => showProblems(['state'])}
                        >
                          <option value="">Select state</option>
                          {INDIAN_STATES.map((state) => (
                            <option key={state}>{state}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          {...inputProps}
                          type={field.type ?? 'text'}
                          inputMode={field.digits ? 'numeric' : undefined}
                          value={value}
                          placeholder={field.placeholder}
                          onChange={(e) => typeInto(field.name, e.currentTarget)}
                          onBlur={() => {
                            update(field.name, normaliseField(field.name, fields));
                            // Just passing through an empty field isn't a mistake yet.
                            if (value.trim()) showProblems([field.name]);
                          }}
                        />
                      )}
                      {field.name === 'whatsappNumber' && (
                        <label className="inline-flex cursor-pointer items-center gap-2 pt-0.5 text-sm text-[var(--muted)]">
                          <input
                            type="checkbox"
                            className="h-4 w-4 rounded accent-[var(--ink)]"
                            checked={whatsappSame}
                            onChange={(e) => toggleWhatsappSame(e.target.checked)}
                          />
                          Same as mobile number
                        </label>
                      )}
                      {problem && (
                        <p id={`${field.name}-problem`} className="text-sm text-red-600 dark:text-red-400">
                          {problem}
                        </p>
                      )}
                    </div>
                  );
                })}
                {currentStep === 2 && (
                  <div className="space-y-1.5">
                    <label htmlFor="yearEstablished" className={`block ${labelClass}`}>
                      Year established
                      <FieldMark optional />
                    </label>
                    <input
                      id="yearEstablished"
                      inputMode="numeric"
                      className={inputClass}
                      placeholder="e.g. 2015"
                      value={fields.yearEstablished ?? ''}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
                        update('yearEstablished', digits ? Number(digits) : undefined);
                      }}
                    />
                    {yearProblem && <p className="text-sm text-red-600 dark:text-red-400">{yearProblem}</p>}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Step 3: business potential (Onboarding SOP §4). All optional: it helps us offer the right rates. */}
          {currentStep === 3 && (
            <div className={`${sectionClass} space-y-5 animate-fade-in`}>
              <div className="space-y-1">
                <h3 className={sectionHeadingClass}>Business Potential</h3>
                <p className={`text-sm ${mutedTextClass}`}>
                  Rough numbers are fine. They help us offer you the right rates and rooms. Everything here is optional.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {POTENTIAL_NUMBERS.map((n) => (
                  <div key={n.key} className="space-y-1.5">
                    <label htmlFor={`potential-${n.key}`} className={`block ${labelClass}`}>
                      {n.label}
                    </label>
                    <input
                      id={`potential-${n.key}`}
                      inputMode="numeric"
                      className={inputClass}
                      placeholder="e.g. 10"
                      value={fields.potential?.[n.key] ?? ''}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '').slice(0, 9);
                        updatePotential({ [n.key]: digits ? Number(digits) : undefined });
                      }}
                    />
                    {n.hint && <p className={`text-sm ${mutedTextClass}`}>{n.hint}</p>}
                  </div>
                ))}
                <div className="space-y-1.5">
                  <label htmlFor="potential-marketType" className={`block ${labelClass}`}>
                    Your guests are
                  </label>
                  <select
                    id="potential-marketType"
                    className={inputClass}
                    value={fields.potential?.marketType ?? ''}
                    onChange={(e) => updatePotential({ marketType: (e.target.value || undefined) as Potential['marketType'] })}
                  >
                    <option value="">Select</option>
                    <option value="DOMESTIC">Mostly from India</option>
                    <option value="INTERNATIONAL">Mostly from abroad</option>
                    <option value="BOTH">Both</option>
                  </select>
                </div>
              </div>
              {(
                [
                  ['sourceMarkets', 'Main source cities or countries', 'e.g. Bengaluru, Chennai, Dubai'],
                  ['partnerships', 'Hotels and resorts you already work with', 'Names, if you like'],
                  ['preferredSeasons', 'Seasons you book most', 'e.g. Christmas, summer holidays'],
                ] as const
              ).map(([key, label, placeholder]) => (
                <div key={key} className="space-y-1.5">
                  <label htmlFor={`potential-${key}`} className={`block ${labelClass}`}>
                    {label}
                  </label>
                  <input
                    id={`potential-${key}`}
                    className={inputClass}
                    placeholder={placeholder}
                    maxLength={key === 'preferredSeasons' ? 300 : 500}
                    value={fields.potential?.[key] ?? ''}
                    onChange={(e) => updatePotential({ [key]: e.target.value })}
                  />
                </div>
              ))}
              {(
                [
                  ['segments', 'Guests you book', SEGMENTS],
                  ['priceSegments', 'Price range', PRICE_SEGMENTS],
                ] as const
              ).map(([key, label, options]) => (
                <fieldset key={key} className="space-y-2">
                  <legend className={labelClass}>
                    {label}
                    <span className={`ml-1.5 text-sm font-normal ${mutedTextClass}`}>Pick all that apply</span>
                  </legend>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {options.map((o) => {
                      const on = ((fields.potential?.[key] ?? []) as string[]).includes(o.value);
                      return (
                        <button
                          key={o.value}
                          type="button"
                          aria-pressed={on}
                          onClick={() => toggleIn(key, o.value)}
                          className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition-colors ${
                            on
                              ? 'border-[#151515] bg-[#eef36b]/35 dark:border-[#eef36b] dark:bg-[#eef36b]/10'
                              : 'border-[#e2e8f0] hover:border-[#94a3b8] dark:border-[#334155] dark:hover:border-[#64748b]'
                          }`}
                        >
                          <span
                            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                              on
                                ? 'border-[#151515] bg-[#151515] text-white dark:border-[#eef36b] dark:bg-[#eef36b] dark:text-[#151515]'
                                : 'border-[#cbd5e1] dark:border-[#475569]'
                            }`}
                          >
                            {on && <PiCheckBold className="h-3 w-3" />}
                          </span>
                          <span className="min-w-0">
                            <span className="block text-base font-semibold text-[#0f172a] dark:text-white">{o.label}</span>
                            <span className={`block text-sm ${mutedTextClass}`}>{o.hint}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              ))}
            </div>
          )}

          {/* Step 4: proof documents and the privacy notice */}
          {currentStep === 4 && (
            <div className="space-y-6 animate-fade-in">
              {session ? (
                <div className={`${sectionClass} space-y-4`}>
                  <div className="space-y-1">
                    <h3 className={sectionHeadingClass}>
                      Business proof
                      <FieldMark optional />
                    </h3>
                    <p className={`text-sm ${mutedTextClass}`}>
                      GST certificate, trade licence, Udyam registration, visiting card or a trade membership. No GST? That
                      is fine: share any business proof and we will check it by hand. We never ask for Aadhaar.
                    </p>
                  </div>

                  <form
                    onSubmit={handleUpload}
                    className="grid gap-4 rounded-xl border border-[#e2e8f0] p-4 dark:border-[#1e293b] sm:grid-cols-[1fr_1fr_auto] sm:items-end"
                  >
                    <label className="block space-y-1.5">
                      <span className={labelClass}>
                        Document Type
                        <FieldMark />
                      </span>
                      <select name="docType" className={inputClass}>
                        {DOC_TYPES.map((d) => (
                          <option key={d.value} value={d.value}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1.5">
                      <span className={labelClass}>
                        Select File
                        <FieldMark />
                      </span>
                      <input
                        name="file"
                        type="file"
                        required
                        accept=".pdf,.jpg,.jpeg,.png"
                        className="block h-11 w-full text-sm text-[#64748b] file:mr-3 file:h-11 file:cursor-pointer file:rounded-xl file:border file:border-solid file:border-[#cbd5e1] file:bg-[#fff] file:px-3 file:text-sm file:font-medium file:text-[#1e293b] hover:file:bg-[#f1f5f9] dark:text-[#94a3b8] dark:file:border-[#475569] dark:file:bg-[#1e293b] dark:file:text-[#f8fafc] dark:hover:file:bg-[#334155]"
                      />
                    </label>
                    <button type="submit" disabled={busy} className={primaryButtonClass}>
                      Upload
                    </button>
                  </form>

                  {/* Uploaded documents list */}
                  <div className="space-y-2">
                    <span className={`block ${sectionHeadingClass} !text-[#64748b] dark:!text-[#94a3b8]`}>Uploaded Files</span>
                    <ul className="space-y-2 text-base">
                      {documents.map((doc) => (
                        <li
                          key={doc.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-[#e2e8f0] px-3.5 py-3 dark:border-[#1e293b]"
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <PiFileTextLight className="h-4 w-4 shrink-0 text-[#64748b] dark:text-[#94a3b8]" />
                            <span className="max-w-[200px] truncate text-[#1e293b] dark:text-[#e2e8f0]">{doc.fileName}</span>
                          </span>
                          <span className={`shrink-0 text-xs font-semibold uppercase tracking-wider ${mutedTextClass}`}>
                            {doc.docType}
                          </span>
                        </li>
                      ))}
                      {documents.length === 0 && (
                        <li
                          className={`rounded-xl border border-dashed border-[#e2e8f0] py-3 text-center text-base dark:border-[#1e293b] ${mutedTextClass}`}
                        >
                          No documents uploaded yet.
                        </li>
                      )}
                    </ul>
                  </div>
                </div>
              ) : (
                <div className={`${sectionClass} space-y-4 p-8 text-center`}>
                  <p className={`text-base ${mutedTextClass}`}>
                    You must initialize your draft registration before uploading files.
                  </p>
                  <button type="button" onClick={startDraft} disabled={busy} className={`${primaryButtonClass} mx-auto`}>
                    Initialize Registration Draft
                  </button>
                </div>
              )}

              <div className={`${sectionClass} space-y-4`}>
                <h3 className={sectionHeadingClass}>Privacy</h3>
                <p className={`text-sm ${mutedTextClass}`}>
                  Parakkat uses these details only to check your business, set up your partner account and talk to you
                  about bookings. Your documents are seen only by our B2B and finance staff, and kept only as long as
                  needed.
                </p>
                {(
                  [
                    ['privacyAccepted', 'I have read the privacy notice and agree to it', false],
                    ['contactConsent', 'Send me rate updates and offers on my chosen channel', true],
                  ] as const
                ).map(([key, label, optional]) => (
                  <label key={key} className="flex cursor-pointer select-none items-start gap-3">
                    <input
                      type="checkbox"
                      checked={!!fields[key]}
                      disabled={busy}
                      onChange={(e) => update(key, e.target.checked)}
                      className="mt-1 h-4 w-4 shrink-0 accent-[#151515] disabled:opacity-50"
                    />
                    <span className="text-base text-[#0f172a] dark:text-white">
                      {label}
                      <FieldMark optional={optional} />
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Stepper wizard navigation controls */}
          <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 border-t border-[#e2e8f0] bg-[var(--card)] pb-4 pt-4 dark:border-[#1e293b]">
            {/* Fields hidden under this bar: fade them out and offer a way down. */}
            {moreBelow && (
              <>
                <div className="pointer-events-none absolute inset-x-0 -top-12 h-12 bg-gradient-to-t from-[var(--card)] to-transparent" />
                <button
                  type="button"
                  onClick={() => window.scrollBy({ top: window.innerHeight * 0.6, behavior: 'smooth' })}
                  className="absolute -top-14 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-[#cbd5e1] bg-[#fff] px-4 py-1.5 text-sm font-bold text-[#151515] transition-colors hover:bg-[#f1f5f9] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#151515]/15 dark:!border-[#475569] dark:!bg-[#1e293b] dark:text-[#e2e8f0] dark:hover:!bg-[#334155]"
                >
                  More fields below
                  <PiArrowDownBold className="h-4 w-4 text-[#151515] motion-safe:animate-bounce dark:text-white" />
                </button>
              </>
            )}
            <div>
              {currentStep > 1 && (
                <button type="button" onClick={goBack} disabled={busy} className={secondaryButtonClass}>
                  ← Previous
                </button>
              )}
            </div>

            <div className="flex items-center gap-3">
              {currentStep < 4 ? (
                <button type="button" onClick={goNext} disabled={busy} className={primaryButtonClass}>
                  {busy && <Spinner />}
                  {busy ? 'Saving...' : 'Next Step →'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={submit}
                  disabled={busy || !session || !!submitBlocker}
                  title={submitBlocker ?? undefined}
                  className={`${primaryButtonClass} disabled:cursor-not-allowed disabled:opacity-40`}
                >
                  {busy && <Spinner />}
                  {busy ? 'Submitting...' : 'Submit Verification'}
                </button>
              )}
            </div>
          </div>

          {currentStep === 4 && submitBlocker && (
            <p role="status" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-400">
              {submitBlocker}{' '}
              {problemFields.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    showProblems(problemFields.map((f) => f.name));
                    setCurrentStep(STEPS.find((s) => s.fields.includes(problemFields[0]))?.num ?? 1);
                  }}
                  className="font-medium underline"
                >
                  Go to {problemFields[0].label}
                </button>
              )}
            </p>
          )}
        </div>
      </div>
    </AuthShell>
  );
}

function extractError(err: unknown): string {
  const data = (err as {
    response?: { data?: { message?: string; details?: { fieldErrors?: Record<string, string[] | undefined> } } };
  }).response?.data;
  // Name the fields that failed instead of a bare "Validation failed".
  const fieldErrors = data?.details?.fieldErrors;
  if (fieldErrors) {
    const problems = Object.values(fieldErrors)
      .map((messages) => messages?.[0])
      .filter((message): message is string => Boolean(message));
    if (problems.length > 0) return `Please check: ${problems.join(', ')}`;
  }
  return data?.message ?? 'Something went wrong';
}
