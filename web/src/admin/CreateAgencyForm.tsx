import { type ReactNode, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as adminApi from '../api/admin.api';
import { StepModal } from './StepModal';
/** The server's own message, or a plain one. */
const extractError = (err: unknown): string =>
  (err as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'The agency could not be created';
import { CountryPicker } from '../shared/CountryPicker';
import { PhoneInput } from '../shared/PhoneInput';
import { countryByName } from '../shared/countries';
import {
  INDIAN_STATES,
  acceptTyping,
  formatProblem,
  isIndianAddress,
  normaliseField,
  type TextField,
} from '../onboarding/validation';
import type { BusinessType, ContactChannel, DraftFields } from '../types/onboarding';

/**
 * Direct onboarding by the resort's staff (admin or sales executive): the same details the agency gives
 * on its own registration form, without the business potential step. The agency is active at once.
 */

interface FieldDef {
  name: TextField;
  label: string;
  placeholder?: string;
  optional?: boolean;
  type?: string;
}

const CONTACT: FieldDef[] = [
  { name: 'legalName', label: 'Legal business name', placeholder: 'As on the business papers' },
  { name: 'tradeName', label: 'Trade name', optional: true, placeholder: 'If different from the legal name' },
  { name: 'businessType', label: 'Business type', optional: true },
  { name: 'repName', label: 'Owner / authorised contact', placeholder: 'Full name' },
  { name: 'repDesignation', label: 'Designation', optional: true, placeholder: 'e.g. Director' },
  { name: 'repMobile', label: 'Mobile' },
  { name: 'whatsappNumber', label: 'WhatsApp', optional: true },
  { name: 'businessContactEmail', label: 'Email (used to sign in)', type: 'email', placeholder: 'contact@company.com' },
];

const ADDRESS: FieldDef[] = [
  { name: 'addressLine1', label: 'Address line 1', placeholder: 'Building, street' },
  { name: 'addressLine2', label: 'Address line 2', optional: true, placeholder: 'Area, landmark' },
  { name: 'city', label: 'City', placeholder: 'e.g. Kochi' },
  { name: 'state', label: 'State', placeholder: 'e.g. Kerala' },
  { name: 'postalCode', label: 'Postal code', placeholder: '6-digit PIN code' },
  { name: 'country', label: 'Country' },
  { name: 'website', label: 'Website', optional: true, placeholder: 'www.example.com' },
  { name: 'socialProfile', label: 'Social media page', optional: true, placeholder: 'Instagram or Facebook link' },
  { name: 'googleProfile', label: 'Google Business profile', optional: true, placeholder: 'Link or business name' },
  { name: 'branches', label: 'Branches', optional: true, placeholder: 'How many, and where' },
];

const PROOFS: FieldDef[] = [
  { name: 'gstin', label: 'GSTIN', optional: true, placeholder: '32AABCP1234C1Z9' },
  { name: 'pan', label: 'Business PAN', optional: true, placeholder: 'AAAAA0000A' },
  { name: 'referralSource', label: 'How did they hear about Parakkat?', optional: true, placeholder: 'e.g. our sales team, Instagram' },
  { name: 'preferredLanguage', label: 'Preferred language', optional: true, placeholder: 'e.g. English, Malayalam, Hindi' },
  { name: 'preferredChannel', label: 'Best way to reach them', optional: true },
];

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

const PHONES: TextField[] = ['repMobile', 'whatsappNumber'];

const inputClass =
  'h-11 w-full rounded-xl border border-[var(--field-border)] bg-[var(--card)] px-3.5 text-sm text-[var(--ink)] outline-none placeholder:text-[var(--muted)] focus:border-[var(--ink)] aria-[invalid=true]:border-red-500';

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <div>
        <h4 className="text-base font-bold text-[var(--ink)]">{title}</h4>
        {hint && <p className="text-sm text-[var(--muted)]">{hint}</p>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

const STEP_NAMES = ['Agency & contact', 'Address & profile', 'Proofs & terms'];

export function CreateAgencyForm({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [fields, setFields] = useState<DraftFields>({ country: 'India' });
  const [isIndependent, setIsIndependent] = useState(false);
  const [whatsappSame, setWhatsappSame] = useState(false);
  const [tier, setTier] = useState('C');
  const [registrationProof, setRegistrationProof] = useState<File | null>(null);
  const [addressProof, setAddressProof] = useState<File | null>(null);
  const [shown, setShown] = useState<Set<TextField>>(new Set());
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const { data: tiers } = useQuery({ queryKey: ['tiers'], queryFn: adminApi.listTiers });

  const proofs = PROOFS.filter((f) => !(isIndependent && f.name === 'gstin'));
  const stepFields = [CONTACT, ADDRESS, proofs];

  function problemOf(f: FieldDef): string | null {
    const value = (fields[f.name] ?? '').trim();
    if (!value) return f.optional ? null : `Enter the ${f.label.replace(/ \(.*\)$/, '').toLowerCase()}`;
    return formatProblem(f.name, fields);
  }

  function update(name: TextField, value: string) {
    setFields((prev) => {
      const next = { ...prev, [name]: value };
      if (name === 'repMobile' && whatsappSame) next.whatsappNumber = value;
      return next;
    });
  }

  const mutation = useMutation({
    mutationFn: () => {
      const fd = new FormData();
      const put = (key: string, name: TextField) => {
        const v = normaliseField(name, fields);
        if (v) fd.append(key, v);
      };
      put('legalName', 'legalName');
      put('tradeName', 'tradeName');
      if (fields.businessType) fd.append('businessType', fields.businessType);
      put('repName', 'repName');
      put('repDesignation', 'repDesignation');
      put('contactPhone', 'repMobile');
      put('whatsappNumber', 'whatsappNumber');
      put('contactEmail', 'businessContactEmail');
      for (const f of ADDRESS) put(f.name, f.name);
      if (!isIndependent) put('gstin', 'gstin');
      put('pan', 'pan');
      put('referralSource', 'referralSource');
      put('preferredLanguage', 'preferredLanguage');
      if (fields.preferredChannel) fd.append('preferredChannel', fields.preferredChannel);
      fd.append('tier', tier);
      fd.append('isIndependent', String(isIndependent));
      if (registrationProof) fd.append('registrationProof', registrationProof);
      if (addressProof) fd.append('addressProof', addressProof);
      return adminApi.createAgency(fd);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['agencies'] });
      queryClient.invalidateQueries({ queryKey: ['admin-summary'] });
      onClose();
    },
    onError: (e) => setError(extractError(e)),
  });

  /** Checks the fields of this step; moves on, or saves on the last step. */
  function next() {
    setError(null);
    const here = stepFields[step];
    const wrong = here.filter((f) => problemOf(f));
    if (wrong.length > 0) {
      setShown((prev) => new Set([...prev, ...here.map((f) => f.name)]));
      setError(`Check ${wrong.length === 1 ? 'this field' : `these ${wrong.length} fields`}: ${wrong.map((f) => f.label).join(', ')}`);
      return;
    }
    if (step < STEP_NAMES.length - 1) setStep(step + 1);
    else mutation.mutate();
  }

  function render(f: FieldDef) {
    const value = fields[f.name] ?? '';
    const problem = shown.has(f.name) ? problemOf(f) : null;
    const id = `new-agency-${f.name}`;
    const show = () => setShown((s) => new Set(s).add(f.name));
    const common = { id, 'aria-invalid': !!problem };
    let control: ReactNode;
    if (f.name === 'country') {
      control = (
        <CountryPicker
          {...common}
          label="Country"
          show="name"
          className={`${inputClass} flex items-center gap-2 text-left`}
          value={countryByName(value)}
          onChange={(country) => setFields((prev) => ({ ...prev, country: country.name, state: '' }))}
        />
      );
    } else if (f.name === 'businessType' || f.name === 'preferredChannel') {
      const options = f.name === 'businessType' ? BUSINESS_TYPES : CHANNELS;
      control = (
        <select {...common} className={inputClass} value={value} onChange={(e) => update(f.name, e.target.value)}>
          <option value="">Select</option>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      );
    } else if (f.name === 'state' && isIndianAddress(fields)) {
      control = (
        <select {...common} className={inputClass} value={value} onChange={(e) => update('state', e.target.value)} onBlur={show}>
          <option value="">Select a state</option>
          {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      );
    } else if (PHONES.includes(f.name)) {
      const locked = f.name === 'whatsappNumber' && whatsappSame;
      control = (
        <div className={locked ? 'pointer-events-none opacity-60' : ''}>
          <PhoneInput {...common} className={inputClass} value={value} onChange={(phone) => update(f.name, phone)} onBlur={show} />
        </div>
      );
    } else {
      control = (
        <input
          {...common}
          type={f.type ?? 'text'}
          className={inputClass}
          placeholder={f.placeholder}
          value={value}
          inputMode={f.name === 'postalCode' && isIndianAddress(fields) ? 'numeric' : undefined}
          onChange={(e) => update(f.name, acceptTyping(f.name, e.target.value, fields))}
          onBlur={show}
        />
      );
    }
    return (
      <div key={f.name} className="space-y-1.5">
        <label htmlFor={id} className="block text-sm font-semibold text-[var(--ink)]">
          {f.label}
          {f.optional ? <span className="ml-1 font-normal text-[var(--muted)]">(optional)</span> : <span className="ml-0.5 text-red-500">*</span>}
        </label>
        {control}
        {f.name === 'whatsappNumber' && (
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[var(--muted)]">
            <input
              type="checkbox"
              checked={whatsappSame}
              onChange={(e) => {
                setWhatsappSame(e.target.checked);
                setFields((prev) => ({ ...prev, whatsappNumber: e.target.checked ? prev.repMobile ?? '' : '' }));
              }}
              className="h-4 w-4"
            />
            Same as mobile number
          </label>
        )}
        {problem && <p className="text-sm text-red-600">{problem}</p>}
      </div>
    );
  }

  const fileClass =
    'w-full text-sm text-[var(--muted)] file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-[var(--inner)] file:px-3 file:py-2 file:text-sm file:font-semibold file:text-[var(--ink)]';

  return (
    <StepModal
      title="Create agency"
      steps={STEP_NAMES}
      step={step}
      onClose={onClose}
      onBack={() => { setError(null); setStep(step - 1); }}
      onNext={next}
      busy={mutation.isPending}
      error={error}
      onClearError={() => setError(null)}
      submitLabel="Create agency"
    >
      {step === 0 && (
        <div className="space-y-4">
          <label className="flex cursor-pointer select-none items-center gap-2.5 text-sm font-semibold text-[var(--ink)]">
            <input type="checkbox" checked={isIndependent} onChange={(e) => setIsIndependent(e.target.checked)} className="h-4 w-4" />
            Independent agent (no GST registration)
          </label>
          <Section title="Agency & contact" hint="Fields marked * are required. The email is what the agency signs in with.">{CONTACT.map(render)}</Section>
        </div>
      )}
      {step === 1 && <Section title="Address & profile">{ADDRESS.map(render)}</Section>}
      {step === 2 && (
        <div className="space-y-6">
          <Section title="Proofs & preferences">{proofs.map(render)}</Section>
          <Section title="Commercial terms & documents" hint="The agency is active at once and gets its sign-in details by email.">
            <div className="space-y-1.5">
              <label htmlFor="new-agency-tier" className="block text-sm font-semibold text-[var(--ink)]">Commercial tier<span className="ml-0.5 text-red-500">*</span></label>
              <select id="new-agency-tier" className={inputClass} value={tier} onChange={(e) => setTier(e.target.value)}>
                {(tiers ? Object.keys(tiers) : ['A', 'B', 'C']).map((t) => <option key={t} value={t}>Tier {t}</option>)}
              </select>
            </div>
            <div className="hidden sm:block" />
            <div className="space-y-1.5">
              <span className="block text-sm font-semibold text-[var(--ink)]">Registration proof <span className="font-normal text-[var(--muted)]">(optional)</span></span>
              <input type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setRegistrationProof(e.target.files?.[0] ?? null)} className={fileClass} />
              {registrationProof && <span className="block text-xs text-[var(--muted)]">{registrationProof.name}</span>}
            </div>
            <div className="space-y-1.5">
              <span className="block text-sm font-semibold text-[var(--ink)]">Address proof <span className="font-normal text-[var(--muted)]">(optional)</span></span>
              <input type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setAddressProof(e.target.files?.[0] ?? null)} className={fileClass} />
              {addressProof && <span className="block text-xs text-[var(--muted)]">{addressProof.name}</span>}
            </div>
          </Section>
        </div>
      )}
    </StepModal>
  );
}
