export interface ObjectStorage {
  startMultipartUpload(key: string, contentType: string): Promise<{ uploadId: string }>;
  signUploadPart(
    key: string,
    uploadId: string,
    partNumber: number,
    maxBytes: number,
    expiresInSeconds: number,
  ): Promise<{ url: string; expiresAt: Date }>;
  listUploadedParts(
    key: string,
    uploadId: string,
  ): Promise<{ partNumber: number; etag: string; size: number }[]>;
  completeMultipartUpload(
    key: string,
    uploadId: string,
    parts: { partNumber: number; etag: string }[],
  ): Promise<{ size: number }>;
  abortMultipartUpload(key: string, uploadId: string): Promise<void>;
  signPutObject(
    key: string,
    contentType: string,
    maxBytes: number,
    expiresInSeconds: number,
  ): Promise<{ url: string; expiresAt: Date }>;
  headObject(key: string): Promise<{ size: number } | null>;
  readRange(key: string, start: number, endInclusive: number): Promise<Buffer>;
  signGetObject(key: string, expiresInSeconds: number): Promise<{ url: string; expiresAt: Date }>;
  deleteObject(key: string): Promise<void>;
  putObject(key: string, body: NodeJS.ReadableStream, contentType: string): Promise<{ size: number }>;
  downloadToFile(key: string, filePath: string): Promise<{ size: number }>;
  listKeys(prefix: string): Promise<string[]>;
  deletePrefix(prefix: string): Promise<number>;
}
