import type { DocType } from '../types/onboarding';

/**
 * Business verification documents of the Onboarding SOP §3. Each is stored under one of the three
 * document types, and its kind is kept as the start of the file name ("Udyam registration · file.pdf"),
 * so reviewers see exactly what was sent.
 */
export const PROOF_KINDS: { value: string; label: string; docType: DocType }[] = [
  { value: 'GST_CERTIFICATE', label: 'GST registration certificate', docType: 'REGISTRATION_PROOF' },
  { value: 'TRADE_LICENCE', label: 'Business registration / trade licence', docType: 'REGISTRATION_PROOF' },
  { value: 'UDYAM', label: 'Udyam registration', docType: 'REGISTRATION_PROOF' },
  { value: 'PAN_CARD', label: 'Business PAN card', docType: 'REGISTRATION_PROOF' },
  { value: 'ADDRESS_PROOF', label: 'Address proof', docType: 'ADDRESS_PROOF' },
  { value: 'TOURISM', label: 'Tourism department recognition', docType: 'OTHER' },
  { value: 'MEMBERSHIP', label: 'IATA / TAAI / IATO membership', docType: 'OTHER' },
  { value: 'VISITING_CARD', label: 'Visiting card', docType: 'OTHER' },
  { value: 'REFERENCE', label: 'Hotel or resort trade reference', docType: 'OTHER' },
  { value: 'AUTHORISATION', label: 'Authorised representative letter', docType: 'OTHER' },
  { value: 'OTHER', label: 'Other document', docType: 'OTHER' },
];

const SEP = ' · ';

/** The label shown for a kind; for "Other document" the name typed in, when there is one. */
export function proofLabel(kind: string, custom?: string): string {
  const typed = custom?.replace(/·/g, '-').trim().slice(0, 80);
  if (kind === 'OTHER' && typed) return typed;
  return PROOF_KINDS.find((k) => k.value === kind)?.label ?? 'Other document';
}

/** The file renamed to start with its kind (or the typed name), ready to upload. */
export function labelledFile(file: File, kind: string, custom?: string): File {
  const label = proofLabel(kind, custom);
  return new File([file], `${label}${SEP}${file.name}`, { type: file.type });
}

/** The kind's label and the original file name, read back from a stored file name. */
export function splitProofName(fileName: string | null | undefined): { kind: string | null; name: string } {
  const name = fileName ?? '';
  const at = name.indexOf(SEP);
  // Any short prefix counts: a listed kind or a name typed in for "Other document".
  if (at > 0 && at <= 80) return { kind: name.slice(0, at), name: name.slice(at + SEP.length) };
  return { kind: null, name };
}
