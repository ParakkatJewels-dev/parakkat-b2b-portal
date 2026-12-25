import { useState } from 'react';
import { Button, Modal } from '../components/ui/kit';

/**
 * Onboarding SOP §7 "Needs information": asks the agency for what is missing. The agency gets the text by
 * email and the registration is marked as waiting for it.
 */
export function NeedsInfoModal({
  name,
  pending,
  onConfirm,
  onClose,
}: {
  name?: string | null;
  pending?: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const text = reason.trim();
  return (
    <Modal
      title="Ask for more information"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={pending || text.length < 3} onClick={() => onConfirm(text)}>
            Send request
          </Button>
        </>
      }
    >
      <p className="mb-3 text-base text-[var(--muted)]">
        {name ? `${name} gets this by email.` : 'The agency gets this by email.'} The registration waits until you mark the
        information as received.
      </p>
      <textarea
        autoFocus
        rows={4}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="What do you need? e.g. A clear copy of the trade licence and the office address proof."
        className="w-full rounded-xl border border-[var(--line)] bg-transparent px-4 py-3 text-base text-[var(--ink)] outline-none focus:border-[var(--ink)]"
      />
    </Modal>
  );
}
