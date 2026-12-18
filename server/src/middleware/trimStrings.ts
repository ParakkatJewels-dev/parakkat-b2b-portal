import type { NextFunction, Request, Response } from 'express';

/**
 * Browser autofill and copy-paste often leave a space at the start or end of a value. The format
 * checks (email, phone, PIN code, GSTIN, PAN, IFSC...) then reject an otherwise correct entry, so
 * every string in a JSON body is trimmed before any route sees it.
 *
 * Passwords are left exactly as typed: a space there can be deliberate, and trimming it would
 * change the password. Webhook bodies are left alone too; they are verified and stored as sent.
 */
const KEEP_AS_TYPED = /password/i;

function trimDeep(value: unknown, key = ''): unknown {
  if (typeof value === 'string') return KEEP_AS_TYPED.test(key) ? value : value.trim();
  if (Array.isArray(value)) return value.map((item) => trimDeep(item, key));
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, trimDeep(v, k)]));
  }
  return value;
}

export function trimStrings(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object' && !req.originalUrl.startsWith('/api/webhooks')) {
    req.body = trimDeep(req.body);
  }
  next();
}
