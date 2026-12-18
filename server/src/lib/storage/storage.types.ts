export interface PutObjectResult {
  storageKey: string;
}

export interface StorageProvider {
  put(key: string, buffer: Buffer, contentType: string): Promise<PutObjectResult>;
  getSignedUrl(key: string, expirySeconds?: number): Promise<string>;
  /** Links for many objects at once, by key. Objects that are missing are left out. */
  getSignedUrls(keys: string[], expirySeconds?: number): Promise<Map<string, string>>;
  delete(key: string): Promise<void>;
}
