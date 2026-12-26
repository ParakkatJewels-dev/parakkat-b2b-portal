import { type ReactNode, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as adminApi from '../api/admin.api';
import { StepModal } from './StepModal';
import { PiArrowsClockwiseBold, PiCheckCircleFill, PiWarningBold } from 'react-icons/pi';
import { Button, Modal } from '../components/ui/kit';
import { useStaffRole } from '../hooks/useStaffRole';
import { passwordOk, suggestPassword } from '../shared/password';
import { PasswordChecklist } from '../shared/PasswordChecklist';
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
import type { BusinessType, ContactChannel, DocType, DraftFields, Potential, PriceSegment, Segment } from '../types/onboarding';
import { PROOF_KINDS, labelledFile, proofLabel } from '../shared/proofKinds';

/**
 * Direct onboarding by the resort's staff (admin or sales executive): the same details the agency gives
 * on its own registration form (contact, address, business potential, proofs). The tier and the first
 * password are asked for last, in a pop-up: sales staff then send it to the admin, an admin activates it.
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
  { name: 'businessType', label: 'Business type' },
  { name: 'repName', label: 'Owner / authorised contact', placeholder: 'Full name' },
  { name: 'repDesignation', label: 'Designation', optional: true, placeholder: 'e.g. Director' },
  { name: 'repMobile', label: 'Mobile' },
  { name: 'whatsappNumber', label: 'WhatsApp' },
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
  { name: 'gstin', label: 'GSTIN', optional: true, placeholder: 'If GST registered' },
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

/** Business potential, as on the registration form (Onboarding SOP §4). All optional. */
const POTENTIAL_NUMBERS: { key: 'monthlyBookings' | 'munnarRoomNights' | 'keralaPackages' | 'averageBookingValue' | 'expectedRoomNights'; label: string; placeholder: string }[] = [
  { key: 'monthlyBookings', label: 'Total bookings per month (all hotels)', placeholder: 'e.g. 25 bookings' },
  { key: 'munnarRoomNights', label: 'Room nights they book in Munnar per month', placeholder: 'e.g. 40 room nights' },
  { key: 'keralaPackages', label: 'Kerala tour packages they sell per month', placeholder: 'e.g. 15 packages' },
  { key: 'averageBookingValue', label: 'Average amount per booking (₹)', placeholder: 'e.g. 15000' },
  { key: 'expectedRoomNights', label: 'Room nights expected with Parakkat per month', placeholder: 'e.g. 10 room nights' },
];
const POTENTIAL_TEXT = [
  ['sourceMarkets', 'Cities or countries their guests come from', 'e.g. Bengaluru, Chennai, Dubai'],
  ['partnerships', 'Hotels or resorts they already book with', 'Type the hotel or resort names'],
  ['preferredSeasons', 'Their busiest travel months or seasons', 'e.g. December, April–May, Onam'],
] as const;
const SEGMENTS: { value: Segment; label: string }[] = [
  { value: 'FIT', label: 'Solo travellers' },
  { value: 'COUPLES', label: 'Couples' },
  { value: 'FAMILY', label: 'Families' },
  { value: 'GROUPS', label: 'Groups' },
  { value: 'CORPORATE_MICE', label: 'Corporate' },
];
const PRICE_SEGMENTS: { value: PriceSegment; label: string }[] = [
  { value: 'BUDGET', label: 'Budget' },
  { value: 'PREMIUM', label: 'Premium' },
  { value: 'LUXURY', label: 'Luxury' },
];

/** Business proof types, as on the registration form; each is sent in its own upload field. */
const DOC_TYPES: { value: DocType; label: string; field: string }[] = [
  { value: 'REGISTRATION_PROOF', label: 'Registration proof', field: 'registrationProof' },
  { value: 'ADDRESS_PROOF', label: 'Address proof', field: 'addressProof' },
  { value: 'OTHER', label: 'Other document', field: 'otherProof' },
];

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

const STEP_NAMES = ['Agency & contact', 'Address & profile', 'Business potential', 'Proofs & submit'];

/** An independent agent is one person: their name stands in for the business and the contact, and the type is Freelancer. */
const INDEPENDENT_CONTACT: FieldDef[] = [
  { name: 'legalName', label: 'Full name', placeholder: 'As on their ID or business papers' },
  { name: 'tradeName', label: 'Business name', optional: true, placeholder: 'If they trade under a name' },
  { name: 'repMobile', label: 'Mobile' },
  { name: 'whatsappNumber', label: 'WhatsApp' },
  { name: 'businessContactEmail', label: 'Email (used to sign in)', type: 'email', placeholder: 'name@example.com' },
];
const INDEPENDENT_ADDRESS = ADDRESS.filter((f) => f.name !== 'branches');

export function CreateAgencyForm({ onClose, independent = false }: { onClose: () => void; independent?: boolean }) {
  const queryClient = useQueryClient();
  const [fields, setFields] = useState<DraftFields>({ country: 'India' });
  // The same onboarding for an agency or an independent agent (a freelancer, one login, no staff).
  const isIndependent = independent;
  const who = independent ? 'agent' : 'agency';
  const contactFields = independent ? INDEPENDENT_CONTACT : CONTACT;
  const addressFields = independent ? INDEPENDENT_ADDRESS : ADDRESS;
  const stepNames = independent ? ['Agent & contact', 'Address & profile', 'Business potential', 'Proofs & submit'] : STEP_NAMES;
  const [whatsappSame, setWhatsappSame] = useState(false);
  const staffRole = useStaffRole();
  // No default tier: it is chosen by hand.
  const [tier, setTier] = useState('');
  const [password, setPassword] = useState(suggestPassword);
  const [result, setResult] = useState<adminApi.StaffCreateResult | null>(null);
  const [potential, setPotential] = useState<Potential>({});
  const [docType, setDocType] = useState<string>(PROOF_KINDS[0].value);
  const [docs, setDocs] = useState<{ id: number; type: string; label: string; file: File }[]>([]);
  const [customDoc, setCustomDoc] = useState('');
  // Tier and password are asked for last, in their own pop-up.
  const [askingTerms, setAskingTerms] = useState(false);
  const [termsError, setTermsError] = useState<string | null>(null);
  const [shown, setShown] = useState<Set<TextField>>(new Set());
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const { data: tiers } = useQuery({ queryKey: ['tiers'], queryFn: adminApi.listTiers });

  const proofs = independent ? PROOFS.map((f) => (f.name === 'pan' ? { ...f, label: 'PAN' } : f)) : PROOFS;
  const stepFields: FieldDef[][] = [contactFields, addressFields, [], proofs];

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
      if (independent) {
        fd.append('businessType', 'FREELANCER');
        put('repName', 'legalName');
      } else {
        if (fields.businessType) fd.append('businessType', fields.businessType);
        put('repName', 'repName');
      }
      put('repDesignation', 'repDesignation');
      put('contactPhone', 'repMobile');
      put('whatsappNumber', 'whatsappNumber');
      put('contactEmail', 'businessContactEmail');
      for (const f of addressFields) put(f.name, f.name);
      put('gstin', 'gstin');
      put('pan', 'pan');
      put('referralSource', 'referralSource');
      put('preferredLanguage', 'preferredLanguage');
      if (fields.preferredChannel) fd.append('preferredChannel', fields.preferredChannel);
      fd.append('tier', tier);
      fd.append('password', password.trim());
      fd.append('isIndependent', String(isIndependent));
      if (Object.keys(potential).length > 0) fd.append('potential', JSON.stringify(potential));
      for (const d of docs) {
        const kind = PROOF_KINDS.find((k) => k.value === d.type);
        const field = DOC_TYPES.find((t) => t.value === kind?.docType)?.field ?? 'otherProof';
        fd.append(field, labelledFile(d.file, d.type, d.label));
      }
      return adminApi.createAgency(fd);
    },
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ['agencies'] });
      queryClient.invalidateQueries({ queryKey: ['applications'] });
      queryClient.invalidateQueries({ queryKey: ['admin-summary'] });
      setAskingTerms(false);
      setResult(r);
    },
    onError: (e) => setTermsError(extractError(e)),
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
    if (step < stepNames.length - 1) setStep(step + 1);
    else if (docs.length === 0) setError('Upload a business proof: GST certificate or any business proof.');
    else { setTermsError(null); setAskingTerms(true); }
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


  if (result) {
    const name = fields.legalName?.trim() || (independent ? 'The agent' : 'The agency');
    return (
      <Modal
        title={result.status === 'ACTIVE' ? (independent ? 'Agent created and active' : 'Agency created and active') : 'Sent to the admin for approval'}
        onClose={onClose}
        footer={<Button variant="primary" onClick={onClose}>Done</Button>}
      >
        <p className="mb-3 text-base text-[var(--muted)]">
          {result.status === 'ACTIVE'
            ? `${name} is active on Tier ${tier} and can sign in and book.`
            : `${name} is in Pending Registrations as "Waiting for admin verification". It becomes active once an admin approves it.`}
        </p>
        <div className="flex items-start gap-3">
          {result.emailSent ? <PiCheckCircleFill className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" /> : <PiWarningBold className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" />}
          <p className="text-base">
            {result.emailSent
              ? <>The sign-in details have been emailed to <strong>{result.loginEmail}</strong>.</>
              : <>The login is ready, but <strong>the email could not be sent</strong>. Share these details yourself.</>}
          </p>
        </div>
        <div className="mt-3 space-y-1 rounded-xl bg-[var(--inner)] px-4 py-3 text-base">
          <div>Email: <strong>{result.loginEmail}</strong></div>
          <div>Password: <strong className="font-mono">{password.trim()}</strong></div>
        </div>
      </Modal>
    );
  }

  return (
    <>
    <StepModal
      title={independent ? 'Create independent agent' : 'Create agency'}
      steps={stepNames}
      step={step}
      onClose={onClose}
      onBack={() => { setError(null); setStep(step - 1); }}
      onNext={next}
      busy={mutation.isPending || askingTerms}
      error={error}
      onClearError={() => setError(null)}
      submitLabel={staffRole ? 'Send to admin for approval' : independent ? 'Create agent' : 'Create agency'}
    >
      {step === 0 && (
        <div className="space-y-4">
          <Section title={independent ? 'Agent & contact' : 'Agency & contact'} hint={`Fields marked * are required. The email is what the ${who} signs in with.`}>{contactFields.map(render)}</Section>
        </div>
      )}
      {step === 1 && <Section title="Address & profile">{addressFields.map(render)}</Section>}
      {step === 2 && (
        <div className="space-y-6">
          <Section title="Business potential" hint="Rough numbers are fine. Everything here is optional.">
            {POTENTIAL_NUMBERS.map((n) => (
              <div key={n.key} className="space-y-1.5">
                <label htmlFor={`potential-${n.key}`} className="block text-sm font-semibold text-[var(--ink)]">{n.label}</label>
                <input
                  id={`potential-${n.key}`}
                  inputMode="numeric"
                  className={inputClass}
                  placeholder={n.placeholder}
                  value={potential[n.key] ?? ''}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 9);
                    setPotential((p) => ({ ...p, [n.key]: digits ? Number(digits) : undefined }));
                  }}
                />
              </div>
            ))}
            <div className="space-y-1.5">
              <label htmlFor="potential-marketType" className="block text-sm font-semibold text-[var(--ink)]">Where their guests come from</label>
              <select
                id="potential-marketType"
                className={inputClass}
                value={potential.marketType ?? ''}
                onChange={(e) => setPotential((p) => ({ ...p, marketType: (e.target.value || undefined) as Potential['marketType'] }))}
              >
                <option value="">Select</option>
                <option value="DOMESTIC">Mostly from India</option>
                <option value="INTERNATIONAL">Mostly from abroad</option>
                <option value="BOTH">Both</option>
              </select>
            </div>
            {POTENTIAL_TEXT.map(([key, label, placeholder]) => (
              <div key={key} className="space-y-1.5 sm:col-span-2">
                <label htmlFor={`potential-${key}`} className="block text-sm font-semibold text-[var(--ink)]">{label}</label>
                <input
                  id={`potential-${key}`}
                  className={inputClass}
                  placeholder={placeholder}
                  maxLength={key === 'preferredSeasons' ? 300 : 500}
                  value={potential[key] ?? ''}
                  onChange={(e) => setPotential((p) => ({ ...p, [key]: e.target.value || undefined }))}
                />
              </div>
            ))}
          </Section>
          {(
            [
              ['segments', 'Type of guests they book', SEGMENTS],
              ['priceSegments', 'Room budget their guests prefer', PRICE_SEGMENTS],
            ] as const
          ).map(([key, label, options]) => (
            <fieldset key={key} className="space-y-2.5">
              <legend className="text-sm font-semibold text-[var(--ink)]">
                {label} <span className="font-normal text-[var(--muted)]">(pick any)</span>
              </legend>
              <div className="flex flex-wrap gap-2">
                {options.map((o) => {
                  const list = (potential[key] ?? []) as string[];
                  const on = list.includes(o.value);
                  return (
                    <label
                      key={o.value}
                      className={`inline-flex cursor-pointer select-none items-center gap-2.5 rounded-full border px-4 py-2 text-sm font-semibold text-[var(--ink)] transition-colors ${on ? 'border-[var(--ink)] bg-black/5 dark:bg-white/10' : 'border-[var(--field-border)] hover:border-[var(--ink)]'}`}
                    >
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => setPotential((p) => ({ ...p, [key]: on ? list.filter((v) => v !== o.value) : [...list, o.value] }))}
                        className="h-4 w-4 shrink-0 cursor-pointer accent-[#151515] dark:accent-white"
                      />
                      {o.label}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </div>
      )}
      {step === 3 && (
        <div className="space-y-6">
          <Section title="Proofs & preferences">{proofs.map(render)}</Section>
          <section className="space-y-3">
            <div>
              <h4 className="text-base font-bold text-[var(--ink)]">
                Business proof<span className="ml-0.5 text-red-500">*</span>
              </h4>
              <p className="text-sm text-[var(--muted)]">Upload at least one: GST certificate, trade licence, Udyam or any other business proof. PDF, JPG or PNG, up to 10 MB.</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select aria-label="Document type" className={`${inputClass} sm:w-72`} value={docType} onChange={(e) => setDocType(e.target.value)}>
                {PROOF_KINDS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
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
              <label className="flex h-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--primary)] px-5 text-sm font-bold text-[var(--on-primary)] hover:bg-[var(--primary-hover)]">
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  multiple
                  className="sr-only"
                  onChange={(e) => {
                    const picked = Array.from(e.currentTarget.files ?? []);
                    e.currentTarget.value = '';
                    if (picked.length === 0) return;
                    setDocs((all) => {
                      const room = Math.max(0, 10 - all.filter((d) => d.type === docType).length);
                      const label = proofLabel(docType, customDoc);
                      return [...all, ...picked.slice(0, room).map((file, i) => ({ id: Date.now() + i, type: docType, label, file }))];
                    });
                  }}
                />
                Upload files
              </label>
            </div>
            <p className="text-xs text-[var(--muted)]">You can pick several files at once, and add more of any type. Up to 10 per type.</p>
            {docs.length > 0 && (
              <ul className="divide-y divide-[var(--line)] text-sm">
                <li className="pb-1 text-xs font-bold uppercase tracking-wide text-[var(--muted)]">{docs.length} {docs.length === 1 ? 'file' : 'files'} added</li>
                {docs.map((d) => (
                  <li key={d.id} className="flex items-center gap-2 py-2">
                    <PiCheckCircleFill className="h-5 w-5 shrink-0 text-emerald-600" />
                    <span className="min-w-0 flex-1 truncate font-semibold text-[var(--ink)]">{d.file.name}</span>
                    <span className="shrink-0 text-[var(--muted)]">{d.label}</span>
                    <button
                      type="button"
                      onClick={() => setDocs((all) => all.filter((x) => x.id !== d.id))}
                      className="shrink-0 rounded-lg px-2 py-1 text-sm font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </StepModal>
    {askingTerms && (
      <Modal
        title={staffRole ? 'Send to the admin for approval' : 'Create and activate'}
        closeOutside={false}
        onClose={mutation.isPending ? () => undefined : () => setAskingTerms(false)}
        footer={
          <>
            <Button onClick={() => setAskingTerms(false)} disabled={mutation.isPending}>Cancel</Button>
            <Button
              variant="primary"
              disabled={mutation.isPending || !tier || !passwordOk(password.trim())}
              onClick={() => { setTermsError(null); mutation.mutate(); }}
            >
              {mutation.isPending ? 'Sending…' : staffRole ? 'Verify and send email' : 'Approve and send email'}
            </Button>
          </>
        }
      >
        <p className="mb-4 text-base text-[var(--muted)]">
          These sign-in details will be emailed to {(independent ? fields.legalName : fields.repName)?.trim() || fields.legalName?.trim() || `the ${who}`}.
          {staffRole ? ` The ${who} becomes active once an admin approves it.` : ''}
        </p>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="new-agency-tier" className="block text-sm font-semibold text-[var(--ink)]">Tier<span className="ml-0.5 text-red-500">*</span></label>
            <select id="new-agency-tier" className={`choice-select tier-select ${inputClass} ${tier ? '' : 'text-[var(--muted)]'}`} value={tier} onChange={(e) => setTier(e.target.value)}>
              <option value="" disabled hidden>Select tier</option>
              {(tiers ? Object.entries(tiers) : []).map(([code, p]) => (
                <option key={code} value={code} data-note={`${p.markupPct}% markup`}>Tier {code}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="new-agency-password" className="block text-sm font-semibold text-[var(--ink)]">Password</label>
            <div className="flex gap-2">
              <input id="new-agency-password" className={`${inputClass} font-mono`} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" spellCheck={false} />
              <button type="button" onClick={() => setPassword(suggestPassword())} className="flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--line)] px-3 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--inner)]">
                <PiArrowsClockwiseBold className="h-4 w-4" /> New
              </button>
            </div>
            <PasswordChecklist password={password.trim()} className="mt-2" />
          </div>
          {termsError && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700 dark:bg-red-950/30 dark:text-red-300">{termsError}</p>}
        </div>
      </Modal>
    )}
    </>
  );
}
