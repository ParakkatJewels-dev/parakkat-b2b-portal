import { INDIA, countryByName } from '../shared/countries';
import { joinPhone, phoneProblem, splitPhone } from '../shared/phone';
import type { DraftFields } from '../types/onboarding';

/** Text fields of the registration form: the ones typed into a box. */
export type TextField = {
  [K in keyof DraftFields]-?: NonNullable<DraftFields[K]> extends string ? K : never;
}[keyof DraftFields];

export const INDIAN_STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh',
  'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep',
  'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry',
  'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand',
  'West Bengal',
];

/** Indian addresses need a state from the list and a 6-digit PIN code; others are looser. */
export function isIndianAddress(fields: DraftFields): boolean {
  const country = fields.country?.trim();
  return !country || country.toLowerCase() === INDIA.name.toLowerCase();
}

// The PAN, GSTIN and IFSC patterns match the server's (onboarding.schema.ts).
const PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const PIN_CODE = /^[1-9]\d{5}$/;
const FOREIGN_POSTAL_CODE = /^[A-Z0-9][A-Z0-9 -]{1,9}$/;
const BANK_ACCOUNT = /^\d{9,18}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const AADHAAR_NUMBER = /^[2-9]\d{11}$/;
const PERSON_OR_PLACE = /^[\p{L}\p{M}][\p{L}\p{M} .,'’()/-]+$/u;
const HAS_LETTER = /\p{L}/u;

/** GST state codes run 01–38, plus 97 for "other territory". */
function isGstStateCode(code: string): boolean {
  const n = Number(code);
  return (n >= 1 && n <= 38) || n === 97;
}

const GST_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** The 15th character of a GSTIN is a check character worked out from the first 14 (same rule as the server). */
function gstinCheckChar(gstin: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = GST_CHARS.indexOf(gstin[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return GST_CHARS[(36 - (sum % 36)) % 36];
}
/** The 4th letter of a PAN says who holds it: P person, C company, F firm, and so on. */
const PAN_HOLDER_TYPES = 'PCHFATBLJG';

/** The holder's PAN, which is characters 3 to 12 of a GSTIN; undefined until the GSTIN is complete and valid. */
export function panFromGstin(gstin: string): string | undefined {
  return GSTIN.test(gstin) && isGstStateCode(gstin.slice(0, 2)) && gstinCheckChar(gstin) === gstin[14] ? gstin.slice(2, 12) : undefined;
}

/** Most characters each field can hold. */
const MAX_LENGTH: Partial<Record<TextField, number>> = {
  pan: 10,
  gstin: 15,
  ifsc: 11,
  postalCode: 10,
  bankAccount: 18,
  city: 100,
  state: 100,
  repDesignation: 100,
  repAadhaarRef: 100,
};
const DEFAULT_MAX_LENGTH = 200;

/** Drops characters that can never belong in the field. */
function allowedCharacters(name: TextField, text: string, fields: DraftFields): string {
  switch (name) {
    case 'pan':
    case 'gstin':
    case 'ifsc':
      return text.toUpperCase().replace(/[^A-Z0-9]/g, '');
    case 'postalCode':
      return isIndianAddress(fields) ? text.replace(/\D/g, '') : text.toUpperCase().replace(/[^A-Z0-9 -]/g, '');
    case 'bankAccount':
      return text.replace(/\D/g, '');
    case 'city':
    case 'state':
    case 'repName':
      return text.replace(/[^\p{L}\p{M} .,'’()/-]/gu, '');
    default:
      return text;
  }
}

/** What a field holds after someone types or pastes `typed` into it. Phone numbers have their own box. */
export function acceptTyping(name: TextField, typed: string, fields: DraftFields): string {
  const previous = fields[name] ?? '';
  const text = allowedCharacters(name, typed, fields);
  const max = name === 'postalCode' && isIndianAddress(fields) ? 6 : (MAX_LENGTH[name] ?? DEFAULT_MAX_LENGTH);
  if (text.length <= max) return text;
  // A full field ignores more typing, rather than pushing its last character out.
  return previous.length === max ? previous : text.slice(0, max);
}

/** Tidies what was typed into the form the server stores: capitals for codes, no spaces, no +91. */
export function normaliseField(name: TextField, fields: DraftFields): string {
  const text = (fields[name] ?? '').trim();
  switch (name) {
    case 'pan':
    case 'gstin':
    case 'ifsc':
      return text.replace(/[\s-]/g, '').toUpperCase();
    case 'postalCode':
      return isIndianAddress(fields) ? text.replace(/[\s-]/g, '') : text.toUpperCase();
    case 'bankAccount':
      return text.replace(/[\s-]/g, '');
    case 'businessContactPhone':
    case 'repMobile':
    case 'whatsappNumber': {
      const { country, number } = splitPhone(text);
      return joinPhone(country, number);
    }
    case 'country':
      return countryByName(text)?.name ?? text;
    case 'state':
      return INDIAN_STATES.find((s) => s.toLowerCase() === text.toLowerCase()) ?? text;
    default:
      return text;
  }
}

export function normaliseFields(fields: DraftFields): DraftFields {
  return Object.fromEntries(
    Object.entries(fields)
      // Dropped Aadhaar reference: no longer asked for (Onboarding SOP §3).
      .filter(([name]) => name !== 'repAadhaarRef')
      .map(([name, value]) => [name, typeof value === 'string' ? normaliseField(name as TextField, fields) : value]),
  );
}

/**
 * The fields as a step saves them. A field still half-typed or wrong (often a later step, such as the GSTIN)
 * is left out rather than sent, so it cannot stop the current step from saving; its own step and Submit check it.
 */
export function draftFields(fields: DraftFields): DraftFields {
  const normalised = normaliseFields(fields);
  return Object.fromEntries(
    Object.entries(normalised).map(([name, value]) =>
      typeof value === 'string' && formatProblem(name as TextField, normalised) ? [name, ''] : [name, value],
    ),
  );
}

/** What is wrong with a filled-in field, or null when it is fine. Blank fields are reported by the form. */
export function formatProblem(name: TextField, fields: DraftFields): string | null {
  const value = normaliseField(name, fields);
  if (value === '') return null;
  switch (name) {
    case 'pan':
      if (!PAN.test(value)) return 'PAN must be 5 letters, 4 numbers and 1 letter, like ABCDE1234F';
      return PAN_HOLDER_TYPES.includes(value[3]) ? null : 'The 4th letter of a PAN must be P, C, H, F, A, T, B, L, J or G';
    case 'gstin': {
      if (!GSTIN.test(value)) return 'GSTIN must be 15 characters, like 32AABCP1234C1Z9';
      if (!isGstStateCode(value.slice(0, 2))) return 'The first 2 numbers of the GSTIN are not a valid state code';
      if (!PAN_HOLDER_TYPES.includes(value[5])) return 'The PAN inside this GSTIN is not valid (its 4th letter)';
      if (gstinCheckChar(value) !== value[14]) return 'This GSTIN is not valid: the last character does not match. Check for a typing mistake';
      const pan = normaliseField('pan', fields);
      return PAN.test(pan) && panFromGstin(value) !== pan
        ? `This GSTIN contains the PAN ${panFromGstin(value)}. Correct the GSTIN, or enter that PAN below`
        : null;
    }
    case 'ifsc':
      return IFSC.test(value) ? null : 'IFSC must be 11 characters with 0 in the 5th place, like HDFC0001234';
    case 'businessContactPhone':
    case 'repMobile':
    case 'whatsappNumber':
      return phoneProblem(value);
    case 'postalCode':
      if (!isIndianAddress(fields)) {
        return FOREIGN_POSTAL_CODE.test(value) ? null : 'Enter a postal code of 2 to 10 letters and numbers';
      }
      return PIN_CODE.test(value) ? null : 'Enter a 6-digit PIN code that does not start with 0';
    case 'bankAccount':
      return BANK_ACCOUNT.test(value) ? null : 'Enter a bank account number of 9 to 18 digits';
    case 'businessContactEmail':
    case 'repEmail':
      return EMAIL.test(value) ? null : 'Enter a valid email, like name@example.com';
    case 'repAadhaarRef':
      return AADHAAR_NUMBER.test(value.replace(/[\s-]/g, ''))
        ? 'Enter the eKYC reference, not the 12-digit Aadhaar number'
        : null;
    case 'country':
      return countryByName(value) ? null : 'Choose a country from the list';
    case 'state':
      if (isIndianAddress(fields)) return INDIAN_STATES.includes(value) ? null : 'Choose a state from the list';
      return PERSON_OR_PLACE.test(value) ? null : 'Use letters only, at least 2';
    case 'city':
    case 'repName':
      return PERSON_OR_PLACE.test(value) ? null : 'Use letters only, at least 2';
    case 'legalName':
    case 'accountHolder':
      return value.length >= 2 && HAS_LETTER.test(value) ? null : 'Enter the full name';
    default:
      return null;
  }
}
