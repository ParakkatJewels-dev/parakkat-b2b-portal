import { useEffect, useRef } from 'react';
import { showAlert, showToast } from '../../lib/alerts';

/**
 * Shows a page's message state as an alert: errors as a popup, the rest as a toast. `onClose` should
 * clear the state, so the same message can be shown again.
 */
export function AlertMessage({
  type = 'error',
  title,
  message,
  onClose,
}: {
  type?: 'error' | 'success' | 'info';
  /** Heading of an error popup; a general one is used when left out. */
  title?: string;
  message: string | null | undefined | false;
  onClose?: () => void;
}) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (!message) return;
    // Deferred so React's development double-run of effects opens it once.
    const timer = setTimeout(() => {
      void (type === 'error' ? showAlert('error', message, title) : showToast(type, message)).then(() => close.current?.());
    });
    return () => clearTimeout(timer);
  }, [type, title, message]);
  return null;
}
