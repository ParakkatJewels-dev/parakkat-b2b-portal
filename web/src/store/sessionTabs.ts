import { getSessionSlot } from './sessionSlot';

/**
 * Which open tabs use a sign-in. A tab opened without signing in shares the latest sign-in's slot
 * (see sessionSlot.ts), so logging out must not end that session while another tab still uses it.
 * Every signed-in tab holds a shared Web Lock named after its slot; the browser drops the lock when
 * the tab closes or crashes, so the count is never stale.
 */
const PREFIX = 'session-slot:';

let held: { name: string; release: () => void } | null = null;

/** Marks this tab as using its current slot. */
export function holdSessionSlot(): void {
  if (typeof navigator === 'undefined' || !navigator.locks) return;
  const name = PREFIX + getSessionSlot();
  if (held?.name === name) return;
  releaseSessionSlot();
  let release = () => {};
  const until = new Promise<void>((resolve) => {
    release = resolve;
  });
  held = { name, release };
  navigator.locks.request(name, { mode: 'shared' }, () => until).catch(() => undefined);
}

export function releaseSessionSlot(): void {
  held?.release();
  held = null;
}

/** True when another open tab is signed in through this tab's slot. Unknown counts as false. */
export async function isSessionSharedWithOtherTabs(): Promise<boolean> {
  if (!held || !navigator.locks) return false;
  const { name } = held;
  try {
    const { held: locks = [] } = await navigator.locks.query();
    return locks.filter((lock) => lock.name === name).length > 1;
  } catch {
    return false;
  }
}
