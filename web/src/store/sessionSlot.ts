/**
 * Per-tab sign-in slot. Each browser tab keeps a random id in sessionStorage and sends it as
 * X-Session-Slot; the API keeps a separate httpOnly refresh cookie per slot. That lets an admin, an
 * agency and an agent stay signed in side by side in different tabs of one browser.
 *
 * - Signing in on the login page always starts a fresh slot, so it never replaces another tab's
 *   sign-in.
 * - A brand-new tab (typed URL, bookmark, link opened in a new tab) picks up the most recently
 *   signed-in slot, so it opens already signed in, the same as before.
 * - The id is not a secret: it only chooses which cookie to use. The tokens stay httpOnly.
 */
const TAB_KEY = 'session_slot';
const LAST_KEY = 'last_session_slot';

function newSlotId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => (b % 36).toString(36)).join('');
}

function read(storage: Storage, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function write(storage: Storage, key: string, value: string): void {
  try {
    storage.setItem(key, value);
  } catch {
    // Storage blocked (private mode etc.): the slot just lives for this page load.
  }
}

let memorySlot: string | null = null;

/** This tab's slot: its own, else the most recent sign-in's, else a new one. */
export function getSessionSlot(): string {
  if (typeof window === 'undefined') return '';
  const slot = read(sessionStorage, TAB_KEY) ?? read(localStorage, LAST_KEY) ?? memorySlot ?? newSlotId();
  memorySlot = slot;
  write(sessionStorage, TAB_KEY, slot);
  return slot;
}

/** Called right before a sign-in: this tab gets its own new slot, leaving other tabs untouched. */
export function startNewSessionSlot(): string {
  const slot = newSlotId();
  memorySlot = slot;
  write(sessionStorage, TAB_KEY, slot);
  write(localStorage, LAST_KEY, slot);
  return slot;
}
