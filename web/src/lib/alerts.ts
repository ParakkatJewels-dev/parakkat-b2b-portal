import type { SweetAlertIcon } from 'sweetalert2';

const loadSwal = () => import('sweetalert2').then((m) => m.default);

/**
 * Fetches the alert library once the page has settled, so it doesn't slow the first load but is
 * already there when an alert is needed, which can be because the connection was lost.
 */
export function preloadAlerts(): void {
  const load = () => void loadSwal().catch(() => undefined); // tried again when an alert is shown
  if ('requestIdleCallback' in window) window.requestIdleCallback(load, { timeout: 5000 });
  else setTimeout(load, 2000);
}

/*
 * The portal's alerts (SweetAlert2), so every page shows messages the same way. Messages are always
 * passed as text, never HTML: they can contain file names or server replies. The look is in
 * styles/index.css under "Alerts".
 */

const BUTTON = 'inline-flex h-12 items-center rounded-full px-6 text-base font-semibold transition-colors';
const PRIMARY = `${BUTTON} bg-[var(--primary)] text-[var(--on-primary)] hover:bg-[var(--primary-hover)]`;
const DANGER = `${BUTTON} bg-[#d93036] text-[#fff] hover:bg-[#b9262c]`;
const SECONDARY = `${BUTTON} bg-[var(--surface)] text-[var(--ink)] ring-1 ring-inset ring-[var(--line)] hover:bg-[var(--inner)]`;

const shared = {
  buttonsStyling: false,
};
const popup = { ...shared, heightAuto: false }; // else SweetAlert2 overrides the page's full-height layout
const classes = (confirmButton: string) => ({ container: 'portal portal-alert', confirmButton, cancelButton: SECONDARY });

/** A check mark for success messages, in a soft green disc like the mark-inactive alert (styles: portal-alert-success-icon). */
const CHECK_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

/** A success message in the same box as the other alerts; it closes by itself, or with OK. */
async function showSuccess(title: string, message?: string): Promise<void> {
  const Swal = await loadSwal();
  await Swal.fire({
    ...popup,
    icon: 'success',
    iconHtml: CHECK_ICON,
    title,
    text: message,
    confirmButtonText: 'OK',
    timer: 3000,
    customClass: { ...classes(PRIMARY), icon: 'portal-alert-success-icon' },
  });
}

const TITLES = { error: 'Something went wrong', warning: 'Please check', info: 'Please note', success: 'Done' };

/** A message the user has to acknowledge. Resolves when it is closed. */
export async function showAlert(type: SweetAlertIcon & keyof typeof TITLES, message: string, title: string = TITLES[type]): Promise<void> {
  if (type === 'success') return showSuccess(title, message);
  const Swal = await loadSwal();
  await Swal.fire({ ...popup, icon: type, title, text: message, confirmButtonText: 'OK', customClass: classes(PRIMARY) });
}

/** A short message in the middle of the screen that goes away by itself. The page stays usable around it. */
export async function showToast(type: 'success' | 'info' | 'warning', message: string): Promise<void> {
  if (type === 'success') return showSuccess(message);
  const Swal = await loadSwal();
  await Swal.fire({
    ...shared,
    toast: true,
    position: 'center',
    icon: type,
    title: message,
    showConfirmButton: false,
    showCloseButton: true,
    timer: 3000,
    timerProgressBar: true,
    didOpen: (toast) => {
      // Give people time to read it while they point at it.
      toast.onmouseenter = Swal.stopTimer;
      toast.onmouseleave = Swal.resumeTimer;
    },
    customClass: classes(PRIMARY),
  });
}

/** Asks before something that can't be undone. Resolves to true only if the user agrees. */
export async function confirmDanger(title: string, message: string, confirmText: string): Promise<boolean> {
  const Swal = await loadSwal();
  const { isConfirmed } = await Swal.fire({
    ...popup,
    icon: 'warning',
    title,
    text: message,
    showCancelButton: true,
    confirmButtonText: confirmText,
    cancelButtonText: 'Cancel',
    reverseButtons: true,
    focusCancel: true, // so a stray Enter doesn't go ahead
    customClass: classes(DANGER),
  });
  return isConfirmed;
}

const AMBER = `${BUTTON} bg-[#b45309] text-[#fff] hover:bg-[#92400e]`;

/** A fixed icon (no user text): a person with a minus sign, for taking away someone's sign-in. */
const USER_OFF_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="4"/><path d="M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1"/><path d="M16 11h6"/></svg>';

/**
 * Asks before turning off someone's access: softer than confirmDanger (it can be undone), with an
 * amber icon and button. Resolves to true only if the user agrees.
 */
export async function confirmDeactivate(title: string, message: string, confirmText: string): Promise<boolean> {
  const Swal = await loadSwal();
  const { isConfirmed } = await Swal.fire({
    ...popup,
    iconHtml: USER_OFF_ICON,
    icon: 'warning',
    title,
    text: message,
    showCancelButton: true,
    confirmButtonText: confirmText,
    cancelButtonText: 'Cancel',
    reverseButtons: true,
    focusCancel: true,
    customClass: { ...classes(AMBER), popup: 'portal-alert-deactivate', icon: 'portal-alert-soft-icon' },
  });
  return isConfirmed;
}

/** Says someone was marked inactive, in the same look as the question before it (confirmDeactivate). */
export async function showDeactivated(title: string, message: string): Promise<void> {
  const Swal = await loadSwal();
  await Swal.fire({
    ...popup,
    iconHtml: USER_OFF_ICON,
    icon: 'warning',
    title,
    text: message,
    confirmButtonText: 'OK',
    customClass: { ...classes(AMBER), popup: 'portal-alert-deactivate', icon: 'portal-alert-soft-icon' },
  });
}

/** Like confirmDanger, with a required reason. Resolves to null if the user backs out. */
export async function askReason(title: string, message: string, confirmText: string): Promise<string | null> {
  const Swal = await loadSwal();
  const { isConfirmed, value } = await Swal.fire<string>({
    ...popup,
    icon: 'warning',
    title,
    text: message,
    input: 'textarea',
    inputLabel: 'Reason',
    inputAttributes: { maxlength: '500' },
    inputValidator: (text) => (text.trim() ? null : 'Enter a reason'),
    showCancelButton: true,
    confirmButtonText: confirmText,
    cancelButtonText: 'Back',
    reverseButtons: true,
    customClass: classes(DANGER),
  });
  return isConfirmed && value ? value.trim() : null;
}
