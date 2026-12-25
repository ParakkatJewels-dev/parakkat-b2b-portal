import { useState } from 'react';
import { Button, Modal } from '../components/ui/kit';

/** The reject pop-up: a required reason the agency sees. Used by admins and sales staff alike. */
export function RejectModal({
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
      title="Reject this registration"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="danger" disabled={pending || text.length < 3} onClick={() => onConfirm(text)}>
            Reject
          </Button>
        </>
      }
    >
      <p className="mb-3 text-base text-[var(--muted)]">
        {name ? <><span className="font-semibold text-[var(--ink)]">{name}</span> sees this reason and cannot sign in.</> : 'The agency sees this reason and cannot sign in.'}
      </p>
      <textarea
        rows={4}
        autoFocus
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason for rejecting"
        className="w-full resize-none rounded-xl bg-[var(--inner)] px-3.5 py-2.5 text-base text-[var(--ink)] outline-none ring-1 ring-inset ring-transparent placeholder:text-[var(--muted)] focus:ring-[var(--accent)]"
      />
      {text.length > 0 && text.length < 3 && <p className="mt-2 text-sm text-red-600">Write at least 3 characters.</p>}
    </Modal>
  );
}
