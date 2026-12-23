import { createSign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { env } from '../../config/env';
import type { LookTab } from './allocationChart';
import type { SheetCell } from './allocationSheet';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SHEETS_URL = 'https://sheets.googleapis.com/v4/spreadsheets';
// Read-only, whatever access the sheet's owner gives the account.
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
const TIMEOUT_MS = 15_000;

const keySchema = z.object({ client_email: z.string().min(1), private_key: z.string().min(1) });

/** A failed Google request. Carries the HTTP status only, never the key or sheet contents. */
export class GoogleSheetsError extends Error {
  constructor(public readonly status: number) {
    super(`Google answered ${status}`);
    this.name = 'GoogleSheetsError';
  }
}

export const hasSheetKey = (): boolean => !!(env.GOOGLE_SERVICE_ACCOUNT_JSON || env.GOOGLE_SERVICE_ACCOUNT_FILE);

let token: { value: string; expiresAt: number } | null = null;

async function accessToken(): Promise<string> {
  if (token && token.expiresAt > Date.now()) return token.value;
  const raw = env.GOOGLE_SERVICE_ACCOUNT_JSON || (await readFile(env.GOOGLE_SERVICE_ACCOUNT_FILE!, 'utf8'));
  const key = keySchema.parse(JSON.parse(raw));
  const now = Math.floor(Date.now() / 1000);
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: key.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 })}`;
  const signature = createSign('RSA-SHA256').update(unsigned).sign(key.private_key).toString('base64url');
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new GoogleSheetsError(res.status);
  const body = (await res.json()) as { access_token: string; expires_in: number };
  token = { value: body.access_token, expiresAt: Date.now() + (body.expires_in - 120) * 1000 };
  return token.value;
}

async function get<T>(path: string, params: Record<string, string>): Promise<T> {
  const res = await fetch(`${SHEETS_URL}/${path}?${new URLSearchParams(params)}`, {
    headers: { authorization: `Bearer ${await accessToken()}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new GoogleSheetsError(res.status);
  return (await res.json()) as T;
}

export async function listTabs(spreadsheetId: string, { visibleOnly = false } = {}): Promise<string[]> {
  const body = await get<{ sheets: { properties: { title: string; hidden?: boolean } }[] }>(spreadsheetId, { fields: 'sheets.properties(title,hidden)' });
  return body.sheets.filter((s) => !visibleOnly || !s.properties.hidden).map((s) => s.properties.title);
}

/** The cells that hold the rooms, the dates and the lists below them. */
const rangeOf = (title: string) => `'${title.replace(/'/g, "''")}'!A1:DZ250`;

const LOOK_FIELDS =
  'sheets(properties.gridProperties.frozenColumnCount,merges,data(rowMetadata(pixelSize,hiddenByUser,hiddenByFilter),columnMetadata(pixelSize,hiddenByUser),' +
  'rowData.values(formattedValue,effectiveFormat(backgroundColor,borders,horizontalAlignment,verticalAlignment,wrapStrategy,textFormat))))';

/** A tab with everything that makes up its look. */
export async function readTabLook(spreadsheetId: string, title: string): Promise<LookTab> {
  const body = await get<{ sheets: LookTab[] }>(spreadsheetId, { ranges: rangeOf(title), fields: LOOK_FIELDS });
  return body.sheets[0] ?? {};
}

/** Text and background colour of the cells that hold the rooms and dates. */
export async function readTab(spreadsheetId: string, title: string): Promise<SheetCell[][]> {
  const body = await get<{ sheets: { data: { rowData?: { values?: SheetCell[] }[] }[] }[] }>(spreadsheetId, {
    ranges: `'${title.replace(/'/g, "''")}'!A1:BZ250`,
    fields: 'sheets.data.rowData.values(formattedValue,effectiveFormat.backgroundColor)',
  });
  return (body.sheets[0]?.data[0]?.rowData ?? []).map((r) => r.values ?? []);
}
