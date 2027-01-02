import { S3Client } from '@aws-sdk/client-s3';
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
});
