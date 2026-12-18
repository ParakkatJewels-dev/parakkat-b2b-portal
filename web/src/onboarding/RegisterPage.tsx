import { type FormEvent, useEffect, useState } from 'react';
import { PiArrowLeftLight, PiArrowRightLight, PiCheckLight, PiFileTextLight } from 'react-icons/pi';
import { Link, useNavigate } from '../lib/router';
import * as onboardingApi from '../api/onboarding.api';
import {
  clearResumeSession,
  loadResumeSession,
  saveResumeSession,
} from '../store/onboardingSession';
import type { DocType, DocumentSummary, DraftFields } from '../types/onboarding';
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
    title: 'Partner Mode & Identity',
    fields: [
      { name: 'legalName', label: 'Legal Name', placeholder: 'As on PAN / GST registration' },
      { name: 'gstin', label: 'GSTIN', placeholder: '22AAAAA0000A1Z5' },
      { name: 'pan', label: 'PAN', placeholder: 'AAAAA0000A' },
    ],
  },
  {
    num: 2,
    title: 'Contact & Office Address',
    fields: [
      { name: 'businessContactEmail', label: 'Business email', type: 'email', placeholder: 'contact@yourcompany.com' },
      { name: 'businessContactPhone', label: 'Business phone' },
      { name: 'addressLine1', label: 'Address line 1', placeholder: 'Building, street' },
      { name: 'addressLine2', label: 'Address line 2', optional: true, placeholder: 'Area, landmark' },
      { name: 'city', label: 'City', placeholder: 'e.g. Kochi' },
      { name: 'state', label: 'State', placeholder: 'e.g. Kerala' },
      { name: 'postalCode', label: 'Postal code', placeholder: '6-digit PIN code', digits: true },
      { name: 'country', label: 'Country' },
    ],
  },
  {
    num: 3,
    title: 'Representative & Bank Setup',
    fields: [
      { name: 'repName', label: 'Representative name', placeholder: 'Full name as on ID' },
      { name: 'repDesignation', label: 'Designation', placeholder: 'e.g. Managing Director' },
      { name: 'repEmail', label: 'Personal email', type: 'email', placeholder: 'name@example.com' },
      { name: 'repMobile', label: 'Personal mobile' },
      // The server stores an opaque eKYC reference, never the raw 12-digit Aadhaar number.
      { name: 'repAadhaarRef', label: 'Aadhaar reference (for eKYC)', placeholder: 'eKYC reference ID, not Aadhaar no.' },
      { name: 'bankAccount', label: 'Bank account number', placeholder: 'e.g. 001234567890', digits: true },
      { name: 'ifsc', label: 'IFSC code', placeholder: 'ABCD0123456' },
      { name: 'accountHolder', label: 'Account holder name', placeholder: 'Name as on bank account' },
    ],
  },
  {
    num: 4,
    title: 'Upload Documents & Submit',
    fields: [],
  },
];

const STEP_HINTS: Record<number, string> = {
  1: 'Select path & identity IDs',
  2: 'Enter contacts & business address',
  3: 'Setup representative & bank keys',
  4: 'Provide KYC documents & submit',
};

const DOC_TYPES: { value: DocType; label: string }[] = [
  { value: 'REGISTRATION_PROOF', label: 'Registration proof' },
  { value: 'ADDRESS_PROOF', label: 'Address proof' },
  { value: 'OTHER', label: 'Other document' },
];

/** Small uppercase heading used for the sections of the form. */
// Larger type than the shared sign-in form, for this long registration form only.
const inputClass = authInputClass.replace('text-sm', 'text-base');
const labelClass = authLabelClass.replace('text-sm', 'text-base');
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

const INDEPENDENT_DESIGNATION = 'Independent Agent';

/** The partner type asked for in the link (?type=agency or ?type=independent), if any. */
function linkedPartnerType(): boolean | undefined {
  const type = new URLSearchParams(window.location.search).get('type');
  return type === 'independent' ? true : type === 'agency' ? false : undefined;
}

/** Switches the form between independent agent (no GSTIN, fixed designation) and agency. */
function withPartnerType(fields: DraftFields, isIndependent: boolean): DraftFields {
  if (isIndependent) return { ...fields, isIndependent, gstin: '', repDesignation: INDEPENDENT_DESIGNATION };
  return {
    ...fields,
    isIndependent,
    repDesignation: fields.repDesignation === INDEPENDENT_DESIGNATION ? '' : fields.repDesignation,
  };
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
  if (field.name === 'gstin' && fields.isIndependent) return null;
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
    withPartnerType({ country: 'India', repDesignation: '' }, linkedPartnerType() ?? false),
  );
  const [session, setSession] = useState(() => loadResumeSession());
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Fields whose problem may be shown: ones the person has left, or tried to go past.
  const [checked, setChecked] = useState<ReadonlySet<TextField>>(new Set());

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
        // The type picked on the sign-in page wins over the one the draft was saved with.
        setFields((prev) => {
          const saved = normaliseFields({ ...prev, ...filled });
          return withPartnerType(saved, linkedPartnerType() ?? !!saved.isIndependent);
        });
        return onboardingApi.listDocuments(session.applicationId, session.resumeToken);
      })
      .then((res) => res && setDocuments(res.documents))
      .catch(() => {
        clearResumeSession();
        setSession(null);
      });
  }, [session, navigate]);

  function update(name: keyof DraftFields, value: string | boolean) {
    setFields((prev) => ({ ...prev, [name]: value }));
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

  // Submitting is only possible once every field is filled in correctly and a document is uploaded.
  const problemFields = STEPS.flatMap((s) => s.fields).filter((field) => problemWith(field, fields));
  const submitBlocker =
    problemFields.length > 0
      ? `Fill in or correct ${problemFields.map((f) => f.label).join(', ')} to submit.`
      : documents.length === 0
        ? 'Upload at least one document to submit.'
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
        <h2 className="text-2xl font-medium">Partner Onboarding</h2>
        <p className="mt-1 text-base text-[#151515]/70">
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
                    className={`block text-base transition-colors ${
                      isActive || isCompleted ? 'text-[#151515]' : 'text-[#151515]/60'
                    } ${isCompleted ? 'group-hover:underline group-hover:underline-offset-2' : ''}`}
                  >
                    {step.title}
                  </span>
                  <span className="block text-sm text-[#151515]/60">{STEP_HINTS[step.num]}</span>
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
      <div className="w-full max-w-xl animate-fade-up lg:mx-auto">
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
        <h1 className="mt-6 text-3xl font-bold text-[#0f172a] dark:text-white">{STEPS[currentStep - 1].title}</h1>
        <p className={`mt-1 text-base ${mutedTextClass}`}>
          Please provide precise information. Your details are saved each time you go to the next step.
        </p>

        <AlertMessage message={error} onClose={() => setError(null)} />

        <AlertMessage type="success" message={notice} onClose={() => setNotice(null)} />

        <div className="mt-6 space-y-6">
          {/* Step 1: partner mode */}
          {currentStep === 1 && (
            <div className={`${sectionClass} animate-fade-in`}>
              <span className={`mb-3 block ${sectionHeadingClass} !text-[#64748b] dark:!text-[#94a3b8]`}>Partner Mode</span>
              <label className="flex cursor-pointer select-none items-start gap-3">
                <input
                  type="checkbox"
                  checked={!!fields.isIndependent}
                  disabled={busy}
                  onChange={(e) => {
                    const independent = e.target.checked;
                    setFields((prev) => withPartnerType(prev, independent));
                    // Keep the link in step, so reloading the page doesn't undo the choice.
                    window.history.replaceState(null, '', `?type=${independent ? 'independent' : 'agency'}`);
                  }}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#151515] disabled:opacity-50"
                />
                <span>
                  <span className="block text-base font-medium text-[#0f172a] dark:text-white">
                    Register as Independent Agent
                    <FieldMark optional />
                  </span>
                  <span className={`mt-0.5 block text-sm ${mutedTextClass}`}>
                    Bypasses GST certificate verification. Verification is run solely on PAN & Aadhaar KYC.
                  </span>
                </span>
              </label>
            </div>
          )}

          {/* Fields of the current step */}
          {currentStep < 4 && (
            <div className={`${sectionClass} space-y-4 animate-fade-in`}>
              <h3 className={sectionHeadingClass}>{STEPS[currentStep - 1].title}</h3>
              <p className={`text-sm ${mutedTextClass}`}>
                Fields marked <span className="text-red-600 dark:text-red-400">*</span> are mandatory; the rest are optional.
              </p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {STEPS[currentStep - 1].fields.map((listed) => {
                  const field = forCountry(listed, fields);
                  if (field.name === 'gstin' && fields.isIndependent) {
                    return null;
                  }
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
                      ) : field.name === 'businessContactPhone' || field.name === 'repMobile' ? (
                        <PhoneInput
                          {...inputProps}
                          value={value}
                          onChange={(phone) => update(field.name, phone)}
                          onBlur={() => value && showProblems([field.name])}
                        />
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
                          disabled={field.name === 'repDesignation' && !!fields.isIndependent}
                          onChange={(e) => typeInto(field.name, e.currentTarget)}
                          onBlur={() => {
                            update(field.name, normaliseField(field.name, fields));
                            // Just passing through an empty field isn't a mistake yet.
                            if (value.trim()) showProblems([field.name]);
                          }}
                        />
                      )}
                      {problem && (
                        <p id={`${field.name}-problem`} className="text-sm text-red-600 dark:text-red-400">
                          {problem}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Step 4: documents uploader */}
          {currentStep === 4 && (
            <div className="space-y-6 animate-fade-in">
              {session ? (
                <div className={`${sectionClass} space-y-4`}>
                  <div className="space-y-1">
                    <h3 className={sectionHeadingClass}>Onboarding Identity Documents</h3>
                    <p className={`text-sm ${mutedTextClass}`}>Provide high-resolution registration/address proof files.</p>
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
            </div>
          )}

          {/* Stepper wizard navigation controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e2e8f0] pt-6 dark:border-[#1e293b]">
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
