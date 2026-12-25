/**
 * Builds a storage path for an uploaded document. Supabase Storage refuses keys with characters
 * outside a safe ASCII set (spaces, "·", accents...), so only the file's name is cleaned here; the
 * original name is still stored on the document row and shown to people.
 */
export function documentStorageKey(folder: string, id: string, fileName: string): string {
  const safe =
    fileName
      .normalize('NFKD')
      .replace(/[^A-Za-z0-9._-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(-120) || 'file';
  return `${folder}/${id}/${crypto.randomUUID()}-${safe}`;
}

/**
 * Browsers send file names as UTF-8, but the upload parser reads them as Latin-1, which turns
 * "·" into "Â·". Reads the name back as UTF-8; a name that isn't valid UTF-8 is left as it was.
 */
export function fixUploadName(name: string): string {
  if (!/[\u0080-\u00ff]/.test(name)) return name;
  const decoded = Buffer.from(name, 'latin1').toString('utf8');
  return decoded.includes('\uFFFD') ? name : decoded;
}
