/** The shortest password the portal accepts for an agency login. */
export const PASSWORD_MIN = 6;

/** A readable random password: no 0/O or 1/l/I, so it can be typed from an email. */
export function suggestPassword(): string {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint32Array(10);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}
