/** The portal's password rules, the same ones the server enforces for every new password. */
export const PASSWORD_RULES: { test: (pw: string) => boolean; label: string }[] = [
  { test: (pw) => pw.length >= 10, label: 'At least 10 characters' },
  { test: (pw) => /[A-Z]/.test(pw), label: 'An upper-case letter' },
  { test: (pw) => /[a-z]/.test(pw), label: 'A lower-case letter' },
  { test: (pw) => /\d/.test(pw), label: 'A digit' },
  { test: (pw) => /[^A-Za-z0-9]/.test(pw), label: 'A symbol' },
];

/** True when the password meets every rule. */
export const passwordOk = (pw: string) => PASSWORD_RULES.every((r) => r.test(pw));

/** One short sentence for a password that misses a rule, or null when it is fine. */
export function passwordProblem(pw: string): string | null {
  return passwordOk(pw) ? null : 'The password needs 10 characters with an upper-case letter, a lower-case letter, a digit and a symbol.';
}

/** A readable random password that meets the rules: no 0/O or 1/l/I, so it can be typed from an email. */
export function suggestPassword(): string {
  const sets = ['ABCDEFGHJKMNPQRSTUVWXYZ', 'abcdefghjkmnpqrstuvwxyz', '23456789', '@#$%&*!?'];
  const all = sets.join('');
  const bytes = new Uint32Array(12);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b, i) => (i < sets.length ? sets[i][b % sets[i].length] : all[b % all.length]));
  // Shuffle so the required kinds are not always at the start.
  for (let i = chars.length - 1; i > 0; i--) {
    const j = bytes[i] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
