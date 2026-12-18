import { useState } from 'react';
import { CountryPicker } from './CountryPicker';
import type { Country } from './countries';
import { keepCaret } from './keepCaret';
import { acceptPhoneTyping, joinPhone, splitPhone } from './phone';

/** A mobile number box with a country code dropdown. See phone.ts for the format of `value`. */
export function PhoneInput({
  value,
  onChange,
  onBlur,
  className,
  ...inputProps
}: {
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  className: string;
  id: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}) {
  const [picked, setPicked] = useState<Country>();
  const { country, number } = splitPhone(value, picked);

  function set(next: { country: Country; number: string }) {
    setPicked(next.country);
    onChange(joinPhone(next.country, next.number));
  }

  return (
    <div className="flex gap-2">
      <CountryPicker
        label="Country code"
        show="dial"
        value={country}
        onChange={(c) => set(acceptPhoneTyping(number.replace(/^\+/, ''), c, ''))}
        className={`${className} !w-auto !px-2.5`}
      />
      <input
        {...inputProps}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        value={number}
        placeholder={
          country.minDigits === country.maxDigits ? `${country.maxDigits}-digit mobile` : 'Mobile number'
        }
        onChange={(e) => {
          const next = acceptPhoneTyping(e.target.value, country, number);
          keepCaret(e.currentTarget, e.target.value, next.number);
          set(next);
        }}
        onBlur={onBlur}
        className={`${className} min-w-0 flex-1`}
      />
    </div>
  );
}
