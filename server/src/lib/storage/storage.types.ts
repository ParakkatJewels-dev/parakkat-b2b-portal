export interface PutObjectResult {
  storageKey: string;
}

export interface StorageProvider {
  put(key: string, buffer: Buffer, contentType: string): Promise<PutObjectResult>;
  getSignedUrl(key: string, expirySeconds?: number): Promise<string>;
  /** Links for many objects at once, by key. Objects that are missing are left out. */
  getSignedUrls(keys: string[], expirySeconds?: number): Promise<Map<string, string>>;
  /** A link that a browser can PUT one new file to, for files too big to pass through the API. */
  getUploadUrl(key: string, contentType: string): Promise<string>;
  delete(key: string): Promise<void>;
}
