/**
 * StoragePort for binary attachments (Cloudflare R2 in v2).
 * Keeps binaries out of Supabase's 500 MB DB / 1 GB storage cap.
 */
export interface StorageUploadResult {
  key: string;
  url: string;
  sizeBytes: number;
  contentType: string;
}

export interface StoragePort {
  putObject(params: {
    key: string;
    body: ArrayBuffer | Uint8Array;
    contentType: string;
  }): Promise<StorageUploadResult>;
  getSignedUrl(key: string, expiresInSeconds?: number): Promise<string>;
  deleteObject(key: string): Promise<void>;
}
