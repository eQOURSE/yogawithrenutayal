import { S3Client, S3ServiceException } from '@aws-sdk/client-s3';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { Clock } from '../../core/clock/clock';
import { S3Storage } from './s3-storage';

describe('FR-100, FR-101 and FR-102 S3 storage', () => {
  const bucket = 'private-yoga-test';
  const clock: Clock = { now: () => new Date('2026-12-01T10:00:00Z') };
  let client: S3Client;
  let storage: S3Storage;

  beforeEach(() => {
    client = new S3Client({
      region: 'ap-south-1',
      credentials: { accessKeyId: 'test-key', secretAccessKey: 'test-secret' },
      requestChecksumCalculation: 'WHEN_REQUIRED',
    });
    storage = new S3Storage(client, bucket, clock);
  });

  afterEach(() => client.destroy());

  function mockSend() {
    return jest.spyOn(client as unknown as { send(command: { input: unknown }): Promise<unknown> }, 'send');
  }

  const key = 'sources/input.mp4';
  const absent = () =>
    new S3ServiceException({ name: 'NotFound', $fault: 'client', $metadata: { httpStatusCode: 404 } });
  const gone = () => new S3ServiceException({ name: 'NoSuchUpload', $fault: 'client', $metadata: {} });

  it('signs the upload length, type and expiry for direct thumbnail uploads', async () => {
    const signed = await storage.signPutObject('thumbs/test.jpg', 'image/jpeg', 123, 60);
    const url = new URL(signed.url);
    expect(url.hostname).toBe(`${bucket}.s3.ap-south-1.amazonaws.com`);
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;content-type;host');
    expect(url.searchParams.get('X-Amz-Date')).toBe('20261201T100000Z');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('60');
    expect(signed.expiresAt.toISOString()).toBe('2026-12-01T10:01:00.000Z');
  });

  it('binds a signed part to its upload, part number and exact byte length', async () => {
    const signed = await storage.signUploadPart('sources/input.mp4', 'upload-id', 2, 123, 60);
    const url = new URL(signed.url);
    expect(url.searchParams.get('partNumber')).toBe('2');
    expect(url.searchParams.get('uploadId')).toBe('upload-id');
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;host');
    await expect(storage.signGetObject('../escape', 60)).rejects.toThrow('Invalid storage key');
    await expect(storage.signGetObject('sources/input.mp4', 0)).rejects.toThrow('Invalid storage expiry');
  });

  it('lists every part and preserves the service ETags', async () => {
    const send = mockSend();
    send.mockResolvedValueOnce({
      Parts: [{ PartNumber: 1, Size: 10, ETag: '"first"' }],
      IsTruncated: true,
      NextPartNumberMarker: '1',
    });
    send.mockResolvedValueOnce({
      Parts: [{ PartNumber: 2, Size: 4, ETag: '"last"' }],
      IsTruncated: false,
      NextPartNumberMarker: '2',
    });
    await expect(storage.listUploadedParts('sources/input.mp4', 'upload')).resolves.toEqual([
      { partNumber: 1, size: 10, etag: '"first"' },
      { partNumber: 2, size: 4, etag: '"last"' },
    ]);
    expect(send).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ input: expect.objectContaining({ PartNumberMarker: '1' }) }),
    );
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('reports partial prefix deletion failures', async () => {
    const send = mockSend();
    send.mockResolvedValueOnce({ Contents: [{ Key: 'hls/test/master.m3u8' }] });
    send.mockResolvedValueOnce({ Errors: [{ Code: 'AccessDenied', Key: 'hls/test/master.m3u8' }] });
    await expect(storage.deletePrefix('hls/test/')).rejects.toThrow('S3 object deletion failed');
  });

  it('rejects invalid part numbers, lengths, signing durations and ranges', async () => {
    for (const [id, number] of [
      ['', 1],
      ['upload', 1.5],
      ['upload', 0],
      ['upload', 10001],
    ] as const)
      await expect(storage.signUploadPart(key, id, number, 10, 30)).rejects.toThrow('Invalid upload part');
    for (const size of [0, 1.5]) {
      await expect(storage.signUploadPart(key, 'upload', 1, size, 30)).rejects.toThrow(
        'Invalid upload length',
      );
      await expect(storage.signPutObject(key, 'video/mp4', size, 30)).rejects.toThrow(
        'Invalid upload length',
      );
    }
    for (const duration of [1.5, 0, 604801])
      await expect(storage.signGetObject(key, duration)).rejects.toThrow('Invalid storage expiry');
    for (const [start, end] of [
      [0.5, 2],
      [0, 1.5],
      [-1, 1],
      [2, 1],
    ] as const)
      await expect(storage.readRange(key, start, end)).rejects.toThrow('Invalid storage range');
    await expect(storage.signGetObject(key, 30)).resolves.toMatchObject({
      url: expect.stringContaining(key),
    });
  });

  it('starts uploads and rejects incomplete responses', async () => {
    const send = mockSend().mockResolvedValueOnce({ UploadId: 'multipart-id' }).mockResolvedValueOnce({});
    await expect(storage.startMultipartUpload(key, 'video/mp4')).resolves.toEqual({
      uploadId: 'multipart-id',
    });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ input: { Bucket: bucket, Key: key, ContentType: 'video/mp4' } }),
    );
    await expect(storage.startMultipartUpload(key, 'video/mp4')).rejects.toThrow('upload ID');
  });

  it('checks part metadata and stops on invalid continuation markers', async () => {
    const send = mockSend();
    send.mockResolvedValueOnce({});
    await expect(storage.listUploadedParts(key, 'id')).resolves.toEqual([]);
    for (const part of [
      { Size: 1, ETag: 'tag' },
      { PartNumber: 1, ETag: 'tag' },
      { PartNumber: 1, Size: 1 },
    ]) {
      send.mockResolvedValueOnce({ Parts: [part] });
      await expect(storage.listUploadedParts(key, 'id')).rejects.toThrow('incomplete part metadata');
    }
    send.mockResolvedValueOnce({ IsTruncated: true });
    await expect(storage.listUploadedParts(key, 'id')).rejects.toThrow('did not advance');
    send.mockResolvedValueOnce({ IsTruncated: true, NextPartNumberMarker: '1' });
    send.mockResolvedValueOnce({ IsTruncated: true, NextPartNumberMarker: '1' });
    await expect(storage.listUploadedParts(key, 'id')).rejects.toThrow('did not advance');
  });

  it('orders parts, preserves ETag quoting and handles completion retries', async () => {
    const parts = [
      { partNumber: 2, etag: 'second' },
      { partNumber: 1, etag: '"first"' },
    ];
    const send = mockSend().mockResolvedValueOnce({}).mockResolvedValueOnce({ ContentLength: 7 });
    await expect(storage.completeMultipartUpload(key, 'id', parts)).resolves.toEqual({ size: 7 });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        input: {
          Bucket: bucket,
          Key: key,
          UploadId: 'id',
          MultipartUpload: {
            Parts: [
              { PartNumber: 1, ETag: '"first"' },
              { PartNumber: 2, ETag: '"second"' },
            ],
          },
        },
      }),
    );
    send.mockRejectedValueOnce(gone()).mockResolvedValueOnce({ ContentLength: 7 });
    await expect(storage.completeMultipartUpload(key, 'id', parts)).resolves.toEqual({ size: 7 });
    send.mockRejectedValueOnce(gone()).mockRejectedValueOnce(absent());
    await expect(storage.completeMultipartUpload(key, 'id', parts)).rejects.toMatchObject({
      name: 'NoSuchUpload',
    });
    send.mockResolvedValueOnce({}).mockRejectedValueOnce(absent());
    await expect(storage.completeMultipartUpload(key, 'id', parts)).rejects.toThrow('object is missing');
    send.mockRejectedValueOnce(absent());
    await expect(storage.completeMultipartUpload(key, 'id', parts)).rejects.toMatchObject({
      name: 'NotFound',
    });
    send.mockRejectedValueOnce(new Error('network'));
    await expect(storage.completeMultipartUpload(key, 'id', parts)).rejects.toThrow('network');
  });

  it('preserves service errors outside expected missing-object cases', async () => {
    const send = mockSend()
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(gone())
      .mockRejectedValueOnce(absent());
    await expect(storage.abortMultipartUpload(key, 'id')).resolves.toBeUndefined();
    await expect(storage.abortMultipartUpload(key, 'id')).resolves.toBeUndefined();
    await expect(storage.abortMultipartUpload(key, 'id')).rejects.toMatchObject({ name: 'NotFound' });
    send
      .mockRejectedValueOnce(new Error('network'))
      .mockRejectedValueOnce(absent())
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(gone());
    await expect(storage.abortMultipartUpload(key, 'id')).rejects.toThrow('network');
    await expect(storage.headObject(key)).resolves.toBeNull();
    await expect(storage.headObject(key)).rejects.toThrow('object length');
    await expect(storage.headObject(key)).rejects.toMatchObject({ name: 'NoSuchUpload' });
    send.mockResolvedValueOnce({});
    await expect(storage.deleteObject(key)).resolves.toBeUndefined();
  });

  it('reads the requested bytes and reports missing response bodies', async () => {
    const send = mockSend()
      .mockResolvedValueOnce({ Body: { transformToByteArray: () => Promise.resolve(Uint8Array.of(1, 2)) } })
      .mockResolvedValueOnce({});
    await expect(storage.readRange(key, 3, 4)).resolves.toEqual(Buffer.from([1, 2]));
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ input: { Bucket: bucket, Key: key, Range: 'bytes=3-4' } }),
    );
    await expect(storage.readRange(key, 3, 4)).rejects.toThrow('object body');
  });

  it('streams objects to and from disk and removes incomplete downloads', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'yoga-s3-test-'));
    const file = join(folder, 'result');
    try {
      const send = mockSend();
      send.mockResolvedValueOnce({}).mockResolvedValueOnce({ Body: Readable.from(['one', 'two']) });
      await expect(storage.putObject(key, Readable.from(['one', 'two']), 'video/mp4')).resolves.toEqual({
        size: 6,
      });
      await expect(storage.downloadToFile(key, file)).resolves.toEqual({ size: 6 });
      await expect(readFile(file, 'utf8')).resolves.toBe('onetwo');
      send.mockResolvedValueOnce({});
      await expect(storage.downloadToFile(key, file)).rejects.toThrow('readable object');
      const failed = new Readable({
        read() {
          this.destroy(new Error('interrupted'));
        },
      });
      send.mockResolvedValueOnce({ Body: failed });
      await expect(storage.downloadToFile(key, file)).rejects.toThrow('interrupted');
      await expect(readdir(folder)).resolves.toEqual(['result']);
      await expect(readFile(file, 'utf8')).resolves.toBe('onetwo');
    } finally {
      await rm(folder, { force: true, recursive: true });
    }
  });

  it('paginates listings and deletes objects in bounded batches', async () => {
    const keys = Array.from({ length: 1001 }, (_, index) => ({ Key: 'hls/set/' + index }));
    const send = mockSend()
      .mockResolvedValueOnce({ Contents: [...keys.slice(0, 1000), {}], NextContinuationToken: 'page-2' })
      .mockResolvedValueOnce({ Contents: keys.slice(1000) })
      .mockResolvedValueOnce({ Errors: [] })
      .mockResolvedValueOnce({});
    await expect(storage.deletePrefix('hls/set/')).resolves.toBe(1001);
    expect(send).toHaveBeenCalledTimes(4);
    expect(send).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        input: expect.objectContaining({ ContinuationToken: 'page-2', Prefix: 'hls/set/' }),
      }),
    );
    send.mockResolvedValueOnce({});
    await expect(storage.deletePrefix('hls/empty/')).resolves.toBe(0);
  });
});
