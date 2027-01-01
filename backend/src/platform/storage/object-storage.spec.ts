import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { LocalDiskStorage } from './local-disk-storage';
import { describeObjectStorageContract } from './object-storage.contract';

describeObjectStorageContract(
  (root, baseUrl) =>
    new LocalDiskStorage({ root, signingSecret: 'test-only-storage-signing-secret-0123456789', baseUrl }),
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
    const storage = new LocalDiskStorage({
      root,
      signingSecret: 'test-only-storage-signing-secret-0123456789',
    });
    await expect(storage.headObject('../outside')).rejects.toThrow('Invalid storage key');
  });

  it('FR-100 signs local links from the configured public base URL', async () => {
    const storage = new LocalDiskStorage({
      root,
      signingSecret: 'test-only-storage-signing-secret-0123456789',
      baseUrl: 'http://127.0.0.1:43123',
    });
    const signed = await storage.signGetObject('sources/media/random.mp4', 60);
    expect(signed.url).toMatch(/^http:\/\/127\.0\.0\.1:43123\/v1\/storage\/local\//);
  });

  it('FR-100 keeps part metadata so listing does not reread part bytes', async () => {
    const storage = new LocalDiskStorage({
      root,
      signingSecret: 'test-only-storage-signing-secret-0123456789',
    });
    const key = 'sources/media/random.mp4';
    const { uploadId } = await storage.startMultipartUpload(key, 'video/mp4');
    const signed = await storage.signUploadPart(key, uploadId, 1, 3, 60);
    await storage.putSignedObject(
      new URL(signed.url).pathname.split('/').pop()!,
      Readable.from(Buffer.from('abc')),
    );
    expect(await storage.listUploadedParts(key, uploadId)).toEqual([
      { partNumber: 1, etag: expect.stringMatching(/^"[a-f0-9]{64}"$/), size: 3 },
    ]);
  });

  it('FR-101 abort removes all multipart state', async () => {
    const storage = new LocalDiskStorage({
      root,
      signingSecret: 'test-only-storage-signing-secret-0123456789',
    });
    const key = 'sources/media/random.mp4';
    const { uploadId } = await storage.startMultipartUpload(key, 'video/mp4');
    const signed = await storage.signUploadPart(key, uploadId, 1, 10, 60);
    const token = new URL(signed.url).pathname.split('/').pop();
    expect(token).toBeTruthy();
    await storage.abortMultipartUpload(key, uploadId);
    await expect(storage.listUploadedParts(key, uploadId)).rejects.toThrow();
  });

  it('FR-100 writes a completed object with the quoted SHA-256 part etag', async () => {
    const storage = new LocalDiskStorage({
      root,
      signingSecret: 'test-only-storage-signing-secret-0123456789',
    });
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

  it('FR-100 rejects invalid configuration, tokens, upload ids and part requests', async () => {
    expect(() => new LocalDiskStorage({ root: 'relative', signingSecret: 'x'.repeat(32) })).toThrow(
      'LOCAL_STORAGE_ROOT',
    );
    expect(() => new LocalDiskStorage({ root, signingSecret: 'short' })).toThrow('STORAGE_SIGNING_SECRET');
    const storage = new LocalDiskStorage({
      root,
      signingSecret: 'test-only-storage-signing-secret-0123456789',
    });
    expect(() => storage.verifyToken('', 'get')).toThrow('Invalid storage link');
    expect(() => storage.verifyToken('bad.token', 'get')).toThrow('Invalid storage link');
    await expect(storage.startMultipartUpload('../escape', 'video/mp4')).rejects.toThrow(
      'Invalid storage key',
    );
    expect(() => storage.signUploadPart('sources/a.mp4', 'bad', 1, 1, 60)).toThrow('Invalid upload id');
    const upload = await storage.startMultipartUpload('sources/a.mp4', 'video/mp4');
    expect(() => storage.signUploadPart('sources/a.mp4', upload.uploadId, 0, 1, 60)).toThrow(
      'Invalid upload part',
    );
    await expect(storage.listUploadedParts('sources/a.mp4', 'f'.repeat(32))).rejects.toThrow(
      'Multipart upload not found',
    );
  });

  it('FR-100 handles missing objects and metadata and rejects mismatched multipart etags', async () => {
    const storage = new LocalDiskStorage({
      root,
      signingSecret: 'test-only-storage-signing-secret-0123456789',
    });
    await expect(storage.headObject('sources/missing.mp4')).resolves.toBeNull();
    await expect(storage.readMetadata('sources/missing.mp4')).resolves.toEqual({
      contentType: 'application/octet-stream',
    });
    await expect(
      storage.prepareSignedRead(
        (await storage.signGetObject('sources/missing.mp4', 60)).url.split('/').pop()!,
      ),
    ).rejects.toThrow('Not found');
    const key = 'sources/mismatch.mp4';
    const { uploadId } = await storage.startMultipartUpload(key, 'video/mp4');
    const signed = await storage.signUploadPart(key, uploadId, 1, 3, 60);
    await storage.putSignedObject(
      new URL(signed.url).pathname.split('/').pop()!,
      Readable.from(Buffer.from('abc')),
    );
    await expect(
      storage.completeMultipartUpload(key, uploadId, [{ partNumber: 1, etag: 'wrong' }]),
    ).rejects.toThrow('Invalid multipart etag');
    await storage.deleteObject('sources/missing.mp4');
    await expect(
      storage.readSignedObject(
        (await storage.signGetObject('sources/missing.mp4', 60)).url.split('/').pop()!,
      ),
    ).rejects.toThrow('Not found');
    const fallback = await storage.signPutObject('sources/fallback.bin', undefined as never, 3, 60);
    await storage.putSignedObject(
      new URL(fallback.url).pathname.split('/').pop()!,
      Readable.from(Buffer.from('abc')),
    );
    await expect(storage.readMetadata('sources/fallback.bin')).resolves.toEqual({
      contentType: 'application/octet-stream',
    });
    const read = await storage.signGetObject('sources/fallback.bin', 60);
    await expect(
      storage.readSignedObject(new URL(read.url).pathname.split('/').pop()!, 0, 1),
    ).resolves.toMatchObject({
      data: Buffer.from('ab'),
    });
  });
});
