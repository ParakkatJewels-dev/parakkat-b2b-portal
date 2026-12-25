import axios from 'axios';
import type {
  Application,
  DocType,
  DocumentSummary,
  DraftFields,
} from '../types/onboarding';

// Public onboarding uses its own axios instance — no bearer token and no
// 401-refresh interceptor (a bad resume token is a real 401, not an expired
// session to refresh).
const baseURL = '/api'; // same-origin: the API is part of this Next.js app

const publicClient = axios.create({
  baseURL,
});

function tokenHeader(resumeToken: string) {
  return { headers: { 'x-resume-token': resumeToken } };
}

export async function createDraft(
  fields: DraftFields,
): Promise<{ applicationId: string; resumeToken: string; application: Application }> {
  const res = await publicClient.post('/onboarding/applications', fields);
  return res.data;
}

export async function getDraft(
  applicationId: string,
  resumeToken: string,
): Promise<{ application: Application }> {
  const res = await publicClient.get(
    `/onboarding/applications/${applicationId}`,
    tokenHeader(resumeToken),
  );
  return res.data;
}

export async function updateDraft(
  applicationId: string,
  resumeToken: string,
  fields: DraftFields,
): Promise<{ application: Application }> {
  const res = await publicClient.patch(
    `/onboarding/applications/${applicationId}`,
    fields,
    tokenHeader(resumeToken),
  );
  return res.data;
}

export async function submitApplication(
  applicationId: string,
  resumeToken: string,
): Promise<{ applicationId: string; lifecycleState: string; submittedAt: string }> {
  const res = await publicClient.post(
    `/onboarding/applications/${applicationId}/submit`,
    {},
    tokenHeader(resumeToken),
  );
  return res.data;
}

export async function uploadDocument(
  applicationId: string,
  resumeToken: string,
  docType: DocType,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<DocumentSummary> {
  const form = new FormData();
  form.append('docType', docType);
  form.append('file', file);
  const res = await publicClient.post(
    `/onboarding/applications/${applicationId}/documents`,
    form,
    {
      headers: { 'x-resume-token': resumeToken },
      onUploadProgress: (e) => onProgress?.(e.total ? Math.round((e.loaded / e.total) * 100) : 0),
    },
  );
  return res.data;
}

/** Removes a file from the registration before it is submitted. */
export async function deleteDocument(applicationId: string, resumeToken: string, documentId: string): Promise<void> {
  await publicClient.delete(`/onboarding/applications/${applicationId}/documents/${documentId}`, tokenHeader(resumeToken));
}

export async function listDocuments(
  applicationId: string,
  resumeToken: string,
): Promise<{ documents: DocumentSummary[] }> {
  const res = await publicClient.get(
    `/onboarding/applications/${applicationId}/documents`,
    tokenHeader(resumeToken),
  );
  return res.data;
}

/** Downloads the PDF copy of a submitted registration, named after its application number. */
export async function downloadSummary(applicationId: string, resumeToken: string, fileName: string): Promise<void> {
  const res = await publicClient.get(`/onboarding/applications/${applicationId}/summary.pdf`, {
    ...tokenHeader(resumeToken),
    responseType: 'blob',
  });
  const url = URL.createObjectURL(res.data as Blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export interface StatusLookup {
  number: string;
  legalName: string | null;
  lifecycleState: Application['lifecycleState'];
  submittedAt: string | null;
}

/** Public: an application's status from its number and the email or mobile it was registered with. */
export async function lookupStatus(number: string, contact: string): Promise<StatusLookup> {
  return (await publicClient.post('/onboarding/status-lookup', { number, contact })).data;
}
