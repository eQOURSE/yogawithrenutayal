import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { LocalDiskStorage } from './local-disk-storage';
import { describeObjectStorageContract } from './object-storage.contract';

describeObjectStorageContract(
  (root) => new LocalDiskStorage({ root, signingSecret: 'test-signing-secret-0123456789012345' }),
);

describe('FR-100 and FR-101 LocalDiskStorage edge cases', () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'yoga-storage-'));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('FR-100 rejects path escaping keys', async () => {
    const storage = new LocalDiskStorage({ root, signingSecret: 'test-signing-secret-0123456789012345' });
    await expect(storage.headObject('../outside')).rejects.toThrow('Invalid storage key');
  });

  it('FR-101 abort removes all multipart state', async () => {
    const storage = new LocalDiskStorage({ root, signingSecret: 'test-signing-secret-0123456789012345' });
    const key = 'sources/media/random.mp4';
    const { uploadId } = await storage.startMultipartUpload(key, 'video/mp4');
    const signed = await storage.signUploadPart(key, uploadId, 1, 10, 60);
    const token = new URL(signed.url).pathname.split('/').pop();
    expect(token).toBeTruthy();
    await storage.abortMultipartUpload(key, uploadId);
    await expect(storage.listUploadedParts(key, uploadId)).rejects.toThrow();
  });

  it('FR-100 writes a completed object with the quoted SHA-256 part etag', async () => {
    const storage = new LocalDiskStorage({ root, signingSecret: 'test-signing-secret-0123456789012345' });
    const key = 'sources/media/random.mp4';
    const { uploadId } = await storage.startMultipartUpload(key, 'video/mp4');
    const signed = await storage.signUploadPart(key, uploadId, 1, 13, 60);
    const result = await storage.putSignedObject(
      new URL(signed.url).pathname.split('/').pop()!,
      Readable.from(Buffer.from('hello storage')),
    );
    const etag = result.etag;
    expect(etag).toMatch(/^"[a-f0-9]{64}"$/);
    const completed = await storage.completeMultipartUpload(key, uploadId, [{ partNumber: 1, etag }]);
    expect(completed.size).toBe(13);
    expect(await readFile(join(root, key))).toEqual(Buffer.from('hello storage'));
  });
});
