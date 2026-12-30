import { describe, expect, it } from '@jest/globals';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import type { ObjectStorage } from './object-storage';
import { LocalDiskStorage } from './local-disk-storage';

export function describeObjectStorageContract(create: (root: string) => ObjectStorage): void {
  describe('FR-100 and FR-101 ObjectStorage contract', () => {
    it('supports multipart upload, list, complete, range, signed get and delete', async () => {
      const root = await mkdtemp(join(tmpdir(), 'contract-'));
      const storage = create(root);
      const key = 'sources/media/contract.mp4';
      const { uploadId } = await storage.startMultipartUpload(key, 'video/mp4');
      const first = await storage.signUploadPart(key, uploadId, 1, 5, 60);
      const second = await storage.signUploadPart(key, uploadId, 2, 6, 60);
      const a = await put(storage, first.url, Buffer.from('hello'));
      const b = await put(storage, second.url, Buffer.from(' world'));
      const parts = await storage.listUploadedParts(key, uploadId);
      expect(parts.map((part) => part.partNumber)).toEqual([1, 2]);
      const result = await storage.completeMultipartUpload(key, uploadId, [
        { partNumber: 1, etag: a.etag },
        { partNumber: 2, etag: b.etag },
      ]);
      expect(result.size).toBe(11);
      expect(await storage.readRange(key, 6, 10)).toEqual(Buffer.from('world'));
      const signedGet = await storage.signGetObject(key, 60);
      expect((await get(storage, signedGet.url)).toString()).toBe('hello world');
      await storage.deleteObject(key);
      expect(await storage.headObject(key)).toBeNull();
    });

    it('FR-100 rejects invalid keys and expired links', async () => {
      const root = await mkdtemp(join(tmpdir(), 'contract-'));
      const storage = create(root);
      await expect(storage.headObject('../escape')).rejects.toThrow();
      const { uploadId } = await storage.startMultipartUpload('sources/media/file.mp4', 'video/mp4');
      const expired = await storage.signUploadPart('sources/media/file.mp4', uploadId, 1, 5, -1);
      await expect(put(storage, expired.url, Buffer.from('x'))).rejects.toThrow();
    });
  });
}

async function put(storage: ObjectStorage, url: string, data: Buffer) {
  if (!(storage instanceof LocalDiskStorage)) throw new Error('Contract HTTP harness is not configured');
  const token = new URL(url).pathname.split('/').pop()!;
  return storage.putSignedObject(token, Readable.from(data));
}

async function get(storage: ObjectStorage, url: string) {
  if (!(storage instanceof LocalDiskStorage)) throw new Error('Contract HTTP harness is not configured');
  const token = new URL(url).pathname.split('/').pop()!;
  return (await storage.readSignedObject(token)).data;
}
