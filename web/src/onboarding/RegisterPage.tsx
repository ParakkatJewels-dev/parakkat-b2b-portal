import { useEffect, useState } from 'react';
import type { IconType } from 'react-icons';
import { PiArrowDownBold, PiBriefcaseDuotone, PiCheckBold, PiCrownDuotone, PiUsersDuotone, PiStarDuotone, PiUserDuotone, PiUsersFourDuotone, PiUsersThreeDuotone, PiWalletDuotone, PiArrowLeftLight, PiArrowRightLight, PiCheckLight } from 'react-icons/pi';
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
import { PROOF_KINDS, labelledFile, splitProofName } from '../shared/proofKinds';
import {
  INDIAN_STATES,
  acceptTyping,
  formatProblem,
  isIndianAddress,
  normaliseField,
  draftFields,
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
      { name: 'whatsappNumber', label: 'WhatsApp' },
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
      // SOP §3: GSTIN only if GST registered, PAN where applicable; a business proof is always needed.
      { name: 'gstin', label: 'GSTIN', optional: true, placeholder: 'If GST registered' },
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

const SEGMENTS: { value: Segment; label: string; hint: string; icon: IconType }[] = [
  { value: 'FIT', label: 'Solo travellers', hint: 'Individuals (FIT)', icon: PiUserDuotone },
  { value: 'COUPLES', label: 'Couples', hint: 'Honeymoon, getaways', icon: PiUsersDuotone },
  { value: 'FAMILY', label: 'Families', hint: 'With kids or elders', icon: PiUsersThreeDuotone },
  { value: 'GROUPS', label: 'Groups', hint: 'Friends, tours, clubs', icon: PiUsersFourDuotone },
  { value: 'CORPORATE_MICE', label: 'Corporate', hint: 'Meetings, events (MICE)', icon: PiBriefcaseDuotone },
];

const PRICE_SEGMENTS: { value: PriceSegment; label: string; hint: string; icon: IconType }[] = [
  { value: 'BUDGET', label: 'Budget', hint: 'Value for money', icon: PiWalletDuotone },
  { value: 'PREMIUM', label: 'Premium', hint: 'Comfort and views', icon: PiStarDuotone },
  { value: 'LUXURY', label: 'Luxury', hint: 'Villas and suites', icon: PiCrownDuotone },
];

/** Number boxes of the business-potential step. */
const POTENTIAL_NUMBERS: { key: 'monthlyBookings' | 'munnarRoomNights' | 'keralaPackages' | 'averageBookingValue' | 'expectedRoomNights'; label: string; placeholder: string; hint?: string }[] = [
  { key: 'monthlyBookings', label: 'Total bookings per month (all hotels)', placeholder: 'e.g. 25 bookings' },
  { key: 'munnarRoomNights', label: 'Room nights you book in Munnar per month', placeholder: 'e.g. 40 room nights' },
  { key: 'keralaPackages', label: 'Kerala tour packages you sell per month', placeholder: 'e.g. 15 packages' },
  { key: 'averageBookingValue', label: 'Average amount per booking (₹)', placeholder: 'e.g. 15000' },
  { key: 'expectedRoomNights', label: 'Room nights you expect to book with Parakkat per month', placeholder: 'e.g. 10 room nights', hint: 'Your estimate only, not a commitment. 1 room for 2 nights = 2 room nights.' },
];

const DOC_TYPES: { value: DocType; label: string }[] = [
  { value: 'REGISTRATION_PROOF', label: 'Registration proof' },
  { value: 'ADDRESS_PROOF', label: 'Address proof' },
  { value: 'OTHER', label: 'Other document' },
];
const docLabel = (doc: { fileName: string | null; docType: DocType }) =>
  splitProofName(doc.fileName).kind ?? DOC_TYPES.find((d) => d.value === doc.docType)?.label ?? doc.docType.replace(/_/g, ' ').toLowerCase();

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
          // Already submitted: Register starts a new, empty form. Its status is checked from the sign-in page.
          clearResumeSession();
          setSession(null);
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

  // Going back is always allowed; going forward only once every step before it has its mandatory fields.
  async function jumpToStep(stepNum: number) {
    if (stepNum <= currentStep) {
      setCurrentStep(stepNum);
      return;
    }
    for (const step of STEPS.slice(0, stepNum - 1)) {
      const problem = step.fields.find((field) => problemWith(field, fields));
      if (problem || (step.num === 2 && yearProblem)) {
        setCurrentStep(step.num);
        showProblems(step.fields.map((field) => field.name));
        setTimeout(() => document.getElementById(problem?.name ?? 'yearEstablished')?.focus(), 0);
        return;
      }
    }
    if (!session) return;
    setBusy(true);
    try {
      await onboardingApi.updateDraft(session.applicationId, session.resumeToken, draftFields(fields));
      setCurrentStep(stepNum);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setBusy(false);
    }
  }

  async function startDraft(): Promise<void> {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await onboardingApi.createDraft(draftFields(fields));
      const next = { applicationId: res.applicationId, resumeToken: res.resumeToken };
      saveResumeSession(next);
      setSession(next);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setBusy(false);
    }
  }

  // Uploads need the registration to exist on the server; set it up quietly when step 4 opens without it.
  useEffect(() => {
    if (currentStep === 4 && !session && !busy) void startDraft();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep, session]);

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
        const res = await onboardingApi.createDraft(draftFields(fields));
        const next = { applicationId: res.applicationId, resumeToken: res.resumeToken };
        saveResumeSession(next);
        setSession(next);
      } else {
        await onboardingApi.updateDraft(session.applicationId, session.resumeToken, draftFields(fields));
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

  // Submitting needs the must-fill fields, at least one business proof and the privacy tick.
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
      : documents.length === 0
        ? 'Upload a business proof to submit.'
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

  const [docType, setDocType] = useState<string>(PROOF_KINDS[0].value);
  const [customDoc, setCustomDoc] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  // The file just finished, shown as "Uploaded" for a moment so the user sees it is fully done.
  const [justUploaded, setJustUploaded] = useState<string | null>(null);

  // Every uploaded file, newest first.
  const latestDocuments = documents.slice().sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());
  const [removing, setRemoving] = useState<string | null>(null);

  async function removeDocument(id: string): Promise<void> {
    if (!session) return;
    setRemoving(id);
    setUploadError(null);
    try {
      await onboardingApi.deleteDocument(session.applicationId, session.resumeToken, id);
      setDocuments((all) => all.filter((d) => d.id !== id));
    } catch (err) {
      setUploadError(extractError(err));
    } finally {
      setRemoving(null);
    }
  }

  // Files go up as soon as they are chosen (several at once is fine), so they show in the list straight away.
  async function uploadFile(input: HTMLInputElement): Promise<void> {
    const picked = Array.from(input.files ?? []);
    input.value = '';
    if (picked.length === 0 || !session) return;
    const tooBig = picked.filter((f) => f.size > 10 * 1024 * 1024);
    const files = picked.filter((f) => f.size <= 10 * 1024 * 1024).slice(0, Math.max(0, 20 - documents.length));
    setUploadError(tooBig.length ? `${tooBig.map((f) => f.name).join(', ')}: larger than 10 MB, not uploaded.` : null);
    if (files.length === 0) {
      if (!tooBig.length) setUploadError('You can add up to 20 files. Remove one to add another.');
      return;
    }
    setJustUploaded(null);
    const kind = PROOF_KINDS.find((k) => k.value === docType) ?? PROOF_KINDS[PROOF_KINDS.length - 1];
    try {
      for (const [i, file] of files.entries()) {
        setProgress(0);
        setUploading(files.length > 1 ? `${file.name} (${i + 1} of ${files.length})` : file.name);
        await onboardingApi.uploadDocument(session.applicationId, session.resumeToken, kind.docType, labelledFile(file, kind.value, customDoc), (p) => setProgress(Math.min(p, 99)));
      }
      setProgress(100);
      const res = await onboardingApi.listDocuments(session.applicationId, session.resumeToken);
      setDocuments(res.documents);
      const done = files.length > 1 ? `${files.length} files` : files[0].name;
      setJustUploaded(done);
      setTimeout(() => setJustUploaded((name) => (name === done ? null : name)), 4000);
    } catch (err) {
      setUploadError(extractError(err));
      const res = await onboardingApi.listDocuments(session.applicationId, session.resumeToken).catch(() => null);
      if (res) setDocuments(res.documents);
    } finally {
      setUploading(null);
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
          Please provide precise information.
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
                      placeholder={n.placeholder}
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
                    Where your guests come from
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
                  ['sourceMarkets', 'Cities or countries your guests come from', 'e.g. Bengaluru, Chennai, Dubai'],
                  ['partnerships', 'Hotels or resorts you already book with', 'Type the hotel or resort names'],
                  ['preferredSeasons', 'Your busiest travel months or seasons', 'e.g. December, April–May, Onam'],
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
                  ['segments', 'Type of guests you book', SEGMENTS],
                  ['priceSegments', 'Room budget your guests prefer', PRICE_SEGMENTS],
                ] as const
              ).map(([key, label, options]) => (
                <fieldset key={key} className="space-y-3 border-t border-[#e2e8f0] pt-5 dark:border-[#334155]">
                  <legend className="w-full">
                    <span className={`block ${labelClass}`}>{label}</span>
                    <span className={`mt-0.5 block text-sm ${mutedTextClass}`}>Tap to choose. You can pick more than one.</span>
                  </legend>
                  <div className="flex flex-wrap gap-2.5">
                    {options.map((o) => {
                      const on = ((fields.potential?.[key] ?? []) as string[]).includes(o.value);
                      const Icon = o.icon;
                      return (
                        <button
                          key={o.value}
                          type="button"
                          aria-pressed={on}
                          title={o.hint}
                          onClick={() => toggleIn(key, o.value)}
                          className={`inline-flex items-center gap-2.5 rounded-full border py-2 pl-2 pr-4 text-left transition-colors ${
                            on
                              ? 'border-[#151515] bg-[#151515] text-white dark:border-[#eef36b] dark:bg-[#eef36b] dark:text-[#151515]'
                              : 'border-[#cbd5e1] bg-[#fff] text-[#0f172a] hover:border-[#151515] dark:border-[#475569] dark:bg-transparent dark:text-white dark:hover:border-white'
                          }`}
                        >
                          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${on ? 'bg-[#eef36b] text-[#151515] dark:bg-[#151515] dark:text-[#eef36b]' : 'bg-[#e2e8f0] text-[#151515] dark:bg-[#334155] dark:text-white'}`}>
                            {on ? <PiCheckBold aria-hidden className="h-4 w-4" /> : <Icon aria-hidden className="h-[18px] w-[18px]" />}
                          </span>
                          <span className="leading-tight">
                            <span className="block text-sm font-semibold">{o.label}</span>
                            <span className={`block text-xs ${on ? 'opacity-75' : mutedTextClass}`}>{o.hint}</span>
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
                      <FieldMark />
                    </h3>
                    <p className={`text-sm ${mutedTextClass}`}>Upload at least one: GST certificate, trade licence, Udyam or any other business proof. Pick the type, then upload. PDF, JPG or PNG, up to 10 MB.</p>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <select
                      aria-label="Document type"
                      value={docType}
                      onChange={(e) => setDocType(e.target.value)}
                      className={`${inputClass} sm:w-72`}
                    >
                      {PROOF_KINDS.map((d) => (
                        <option key={d.value} value={d.value}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                    {docType === 'OTHER' && (
                      <input
                        aria-label="Document name"
                        className={`${inputClass} sm:w-56`}
                        value={customDoc}
                        maxLength={80}
                        placeholder="Name it, e.g. Shop licence"
                        onChange={(e) => setCustomDoc(e.target.value)}
                      />
                    )}
                    <label className={`${primaryButtonClass} shrink-0 cursor-pointer justify-center ${uploading || busy ? 'pointer-events-none opacity-60' : ''}`}>
                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png"
                        multiple
                        className="sr-only"
                        disabled={!!uploading || busy}
                        onChange={(e) => void uploadFile(e.currentTarget)}
                      />
                      {uploading ? (
                        <span className="inline-flex items-center gap-2">
                          <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                          Uploading…
                        </span>
                      ) : (
                        'Upload files'
                      )}
                    </label>
                  </div>
                  {(uploading || justUploaded) && (
                    <div className="rounded-xl border border-[#e2e8f0] px-4 py-3 dark:border-[#1e293b]">
                      <div className="flex items-center justify-between gap-3 text-sm">
                        <span className="min-w-0 truncate font-semibold text-[#1e293b] dark:text-[#e2e8f0]">{uploading ?? justUploaded}</span>
                        <span className={`shrink-0 font-bold ${uploading ? 'text-[#1e293b] dark:text-[#e2e8f0]' : 'text-emerald-600'}`}>
                          {uploading ? `${progress}%` : 'Uploaded ✓'}
                        </span>
                      </div>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#e2e8f0] dark:bg-[#1e293b]">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${uploading ? 'bg-[#151515] dark:bg-white' : 'bg-emerald-600'}`}
                          style={{ width: `${uploading ? progress : 100}%` }}
                        />
                      </div>
                    </div>
                  )}
                  {uploadError && (
                    <p role="alert" className="text-sm font-semibold text-red-600 dark:text-red-400">
                      {uploadError}
                    </p>
                  )}
                  <p className={`text-xs ${mutedTextClass}`}>You can pick several files at once, and add more of any type. Up to 20 files.</p>
                  {latestDocuments.length > 0 && (
                    <ul className="divide-y divide-[#e2e8f0] text-sm dark:divide-[#1e293b]">
                      <li className={`pb-1 text-xs font-bold uppercase tracking-wide ${mutedTextClass}`}>
                        {latestDocuments.length} {latestDocuments.length === 1 ? 'file' : 'files'} added
                      </li>
                      {latestDocuments.map((doc) => (
                        <li key={doc.id} className="flex items-center gap-2 py-2">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
                            <PiCheckBold className="h-3 w-3" />
                          </span>
                          <span className="min-w-0 flex-1 truncate font-semibold text-[#1e293b] dark:text-[#e2e8f0]" title={doc.fileName ?? undefined}>
                            {splitProofName(doc.fileName).name}
                          </span>
                          <span className={`shrink-0 ${mutedTextClass}`}>
                            {docLabel(doc)}
                          </span>
                          <button
                            type="button"
                            disabled={removing === doc.id || !!uploading}
                            onClick={() => void removeDocument(doc.id)}
                            className="shrink-0 rounded-lg px-2 py-1 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950/30"
                          >
                            {removing === doc.id ? 'Removing…' : 'Remove'}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : (
                <div className={`${sectionClass} p-8 text-center`}>
                  <p className={`text-base ${mutedTextClass}`}>Getting the upload ready…</p>
                </div>
              )}

              <div className={`${sectionClass} space-y-4`}>
                <h3 className={sectionHeadingClass}>Privacy</h3>
                <p className={`text-sm ${mutedTextClass}`}>
                  We use your details only to verify your business and manage bookings.{' '}
                  <a href="/privacy" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#0f172a] underline underline-offset-4 hover:no-underline dark:text-white">
                    Read our privacy policy
                  </a>
                  .
                </p>
                {(
                  [
                    ['privacyAccepted', 'I have read the privacy notice and agree to it', false],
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
                  className="absolute -top-14 left-1/2 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#cbd5e1] bg-[#fff] px-4 py-1.5 text-sm font-bold text-[#151515] transition-colors hover:bg-[#f1f5f9] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#151515]/15 dark:!border-[#475569] dark:!bg-[#1e293b] dark:text-[#e2e8f0] dark:hover:!bg-[#334155]"
                >
                  More fields below
                  <PiArrowDownBold className="h-4 w-4 text-[#151515] motion-safe:animate-bounce dark:text-white" />
                </button>
              </>
            )}
            <div>
              {currentStep > 1 && (
                <button type="button" onClick={goBack} disabled={busy} className={`${secondaryButtonClass} !border-[#cbd5e1] !bg-[#e2e8f0] !font-semibold hover:!bg-[#cbd5e1] dark:!border-[#475569] dark:!bg-[#334155] dark:hover:!bg-[#475569]`}>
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
