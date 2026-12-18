import { type Country, INDIA, countryByDigits } from './countries';

/**
 * Phone numbers are kept the way the server stores them: Indian ones as 10 digits, all others with
 * their calling code, e.g. +971501234567.
 */

/** Splits a stored number into its country and the part after the calling code. */
export function splitPhone(value: string, picked?: Country): { country: Country; number: string } {
  if (value === '') return { country: picked ?? INDIA, number: '' };
  if (!value.startsWith('+')) return { country: INDIA, number: value };
  const digits = value.slice(1);
  // Several countries share a code (+1, +44), so one the person picked is kept.
  const country = picked && digits.startsWith(picked.dial) ? picked : countryByDigits(digits);
  return country ? { country, number: digits.slice(country.dial.length) } : { country: picked ?? INDIA, number: value };
}

export function joinPhone(country: Country, number: string): string {
  if (number === '' || number.startsWith('+') || country.iso === INDIA.iso) return number;
  return `+${country.dial}${number}`;
}

/** What the number box holds after typing or pasting. A number starting with + also sets the country. */
export function acceptPhoneTyping(
  typed: string,
  country: Country,
  previous: string,
): { country: Country; number: string } {
  let digits = typed.replace(/\D/g, '');
  if (typed.trim().startsWith('+')) {
    const found = digits.startsWith(country.dial) ? country : countryByDigits(digits);
    if (!found) return { country, number: `+${digits.slice(0, 3)}` }; // calling code not complete yet
    country = found;
    digits = digits.slice(found.dial.length);
  } else if (digits.startsWith(country.dial) && digits.length - country.dial.length === country.maxDigits) {
    digits = digits.slice(country.dial.length); // pasted or filled in with the calling code but no +
  }
  if (country.leadingZero) digits = digits.replace(/^0+/, '');
  if (digits.length > country.maxDigits) {
    // A full box ignores more typing, rather than pushing its last digit out.
    digits = previous.length === country.maxDigits ? previous : digits.slice(0, country.maxDigits);
  }
  return { country, number: digits };
}

/** What is wrong with a stored number, or null when it is fine. */
export function phoneProblem(value: string): string | null {
  const { country, number } = splitPhone(value);
  if (number.startsWith('+')) return 'Choose a country code from the list';
  if (country.iso === INDIA.iso) {
    return /^[6-9]\d{9}$/.test(number) ? null : 'Enter a 10-digit mobile number starting with 6, 7, 8 or 9';
  }
  if (number.length >= country.minDigits && number.length <= country.maxDigits) return null;
  const length =
    country.minDigits === country.maxDigits ? `${country.maxDigits}-digit` : `${country.minDigits} to ${country.maxDigits}-digit`;
  return `Enter a ${length} mobile number for +${country.dial}`;
}
