import type { SweetAlertIcon } from 'sweetalert2';
import { PORTAL_FONT } from '../auth/AuthLayout';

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
  // The portal's fonts and colours are scoped to its root element, which alerts render outside of.
  willOpen: (popup: HTMLElement) => {
    popup.style.fontFamily = String(PORTAL_FONT.fontFamily);
  },
};
const popup = { ...shared, heightAuto: false }; // else SweetAlert2 overrides the page's full-height layout
const classes = (confirmButton: string) => ({ container: 'portal portal-alert', confirmButton, cancelButton: SECONDARY });

const TITLES = { error: 'Something went wrong', warning: 'Please check', info: 'Please note', success: 'Done' };

/** A message the user has to acknowledge. Resolves when it is closed. */
export async function showAlert(type: SweetAlertIcon & keyof typeof TITLES, message: string, title: string = TITLES[type]): Promise<void> {
  const Swal = await loadSwal();
  await Swal.fire({ ...popup, icon: type, title, text: message, confirmButtonText: 'OK', customClass: classes(PRIMARY) });
}

/** A short message in the corner that goes away by itself. */
export async function showToast(type: 'success' | 'info' | 'warning', message: string): Promise<void> {
  const Swal = await loadSwal();
  await Swal.fire({
    ...shared,
    toast: true,
    position: 'top-end',
    icon: type,
    title: message,
    showConfirmButton: false,
    showCloseButton: true,
    timer: 4000,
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
