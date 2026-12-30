import { describe, expect, it } from '@jest/globals';
import type { ObjectStorage } from './object-storage';

export function describeObjectStorageContract(create: (root: string) => ObjectStorage): void {
  describe('FR-100 and FR-101 ObjectStorage contract', () => {
    it('supports multipart upload, list, complete, range, signed get and delete', async () => {
      const root = await import('node:fs/promises').then(({ mkdtemp }) =>
        mkdtemp(
          import('node:path').then(({ join }) =>
            join(
              import('node:os').then(({ tmpdir }) => tmpdir()),
              'contract-',
            ),
          ),
        ),
      );
      const storage = create(root);
      const key = 'sources/media/contract.mp4';
      const { uploadId } = await storage.startMultipartUpload(key, 'video/mp4');
      const first = await storage.signUploadPart(key, uploadId, 1, 5, 60);
      const second = await storage.signUploadPart(key, uploadId, 2, 6, 60);
      const a = await fetch(first.url, { method: 'PUT', body: Buffer.from('hello') });
      const b = await fetch(second.url, { method: 'PUT', body: Buffer.from(' world') });
      const parts = await storage.listUploadedParts(key, uploadId);
      expect(parts.map((part) => part.partNumber)).toEqual([1, 2]);
      const result = await storage.completeMultipartUpload(key, uploadId, [
        { partNumber: 1, etag: a.headers.get('etag')! },
        { partNumber: 2, etag: b.headers.get('etag')! },
      ]);
      expect(result.size).toBe(11);
      expect(await storage.readRange(key, 6, 10)).toEqual(Buffer.from('world'));
      const signedGet = await storage.signGetObject(key, 60);
      expect(await (await fetch(signedGet.url)).text()).toBe('hello world');
      await storage.deleteObject(key);
      expect(await storage.headObject(key)).toBeNull();
    });

    it('FR-100 rejects invalid keys and expired links', async () => {
      const root = await import('node:fs/promises').then(({ mkdtemp }) =>
        mkdtemp(
          import('node:path').then(({ join }) =>
            join(
              import('node:os').then(({ tmpdir }) => tmpdir()),
              'contract-',
            ),
          ),
        ),
      );
      const storage = create(root);
      await expect(storage.headObject('../escape')).rejects.toThrow();
      const { uploadId } = await storage.startMultipartUpload('sources/media/file.mp4', 'video/mp4');
      const expired = await storage.signUploadPart('sources/media/file.mp4', uploadId, 1, 5, -1);
      await expect(fetch(expired.url, { method: 'PUT', body: Buffer.from('x') })).resolves.toMatchObject({
        status: 403,
      });
    });
  });
}
