import { describe, expect, it } from '@jest/globals';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import type { ObjectStorage } from './object-storage';
import { LocalDiskStorage } from './local-disk-storage';

export function describeObjectStorageContract(
  create: (root: string, baseUrl?: string) => ObjectStorage,
): void {
  describe('FR-100 and FR-101 ObjectStorage contract', () => {
    it('supports multipart upload, list, complete, range, signed get and delete', async () => {
      const root = await mkdtemp(join(tmpdir(), 'contract-'));
      const holder: { storage?: LocalDiskStorage } = {};
      const server = createServer((request, response) => {
        void (async () => {
          const token = request.url?.split('/').pop() ?? '';
          try {
            if (request.method === 'PUT') {
              const result = await holder.storage!.putSignedObject(token, request);
              response.setHeader('ETag', result.etag).statusCode = 200;
              response.end();
            } else {
              const prepared = await holder.storage!.prepareSignedRead(token);
              response.setHeader('Content-Type', prepared.contentType).statusCode = 200;
              prepared.stream().pipe(response);
            }
          } catch {
            response.statusCode = 403;
            response.end();
          }
        })();
      });
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Contract server did not bind');
      const storage = (holder.storage = create(root, `http://127.0.0.1:${address.port}`) as LocalDiskStorage);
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
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    it('FR-100 rejects invalid keys and expired links', async () => {
      const root = await mkdtemp(join(tmpdir(), 'contract-'));
      const holder: { storage?: LocalDiskStorage } = {};
      const server = createServer((request, response) => {
        void (async () => {
          const token = request.url?.split('/').pop() ?? '';
          try {
            if (request.method === 'PUT') {
              await holder.storage!.putSignedObject(token, request);
              response.statusCode = 200;
              response.end();
            } else {
              holder.storage!.verifyToken(token, 'get');
              response.statusCode = 200;
              response.end();
            }
          } catch {
            response.statusCode = 403;
            response.end();
          }
        })();
      });
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Contract server did not bind');
      const storage = (holder.storage = create(root, `http://127.0.0.1:${address.port}`) as LocalDiskStorage);
      await expect(storage.headObject('../escape')).rejects.toThrow();
      const { uploadId } = await storage.startMultipartUpload('sources/media/file.mp4', 'video/mp4');
      const expired = await storage.signUploadPart('sources/media/file.mp4', uploadId, 1, 5, -1);
      await expect(fetch(expired.url, { method: 'PUT', body: Buffer.from('x') })).resolves.toMatchObject({
        status: 403,
      });
      await expect(fetch(expired.url, { method: 'GET' })).resolves.toMatchObject({ status: 403 });
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    it('FR-102 streams server-side objects, lists prefixes and deletes HLS outputs', async () => {
      const root = await mkdtemp(join(tmpdir(), 'contract-'));
      const storage = create(root);
      const chunk = Buffer.alloc(128 * 1024, 0x61);
      const expectedSize = chunk.length * 17 + 31;
      async function* source() {
        for (let index = 0; index < 17; index += 1) yield chunk;
        yield Buffer.alloc(31, 0x62);
      }

      await storage.putObject('sources/media/input.mp4', Readable.from(source()), 'video/mp4');
      expect(await storage.listKeys('sources/media/')).toEqual(['sources/media/input.mp4']);
      const downloaded = join(root, 'downloaded.mp4');
      await expect(storage.downloadToFile('sources/media/input.mp4', downloaded)).resolves.toEqual({
        size: expectedSize,
      });
      expect((await stat(downloaded)).size).toBe(expectedSize);
      expect((await readFile(downloaded)).subarray(-31)).toEqual(Buffer.alloc(31, 0x62));

      await storage.putObject(
        'hls/media/encode/master.m3u8',
        Readable.from(['#EXTM3U\n']),
        'application/vnd.apple.mpegurl',
      );
      await storage.putObject(
        'hls/media/encode/segment_0_00000.ts',
        Readable.from([Buffer.from('segment')]),
        'video/mp2t',
      );
      expect(await storage.listKeys('hls/media/encode/')).toEqual([
        'hls/media/encode/master.m3u8',
        'hls/media/encode/segment_0_00000.ts',
      ]);
      await expect(storage.deletePrefix('hls/media/encode/')).resolves.toBe(2);
      await expect(storage.listKeys('hls/media/encode/')).resolves.toEqual([]);
      await expect(storage.listKeys('hls/media/encode')).rejects.toThrow('Invalid storage prefix');
    });
  });
}
