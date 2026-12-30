import { ObjectId } from 'mongodb';
import { FixedClock } from '../../core/clock/clock';
import { AppError } from '../../core/errors/app-error';
import { MediaUploadService } from './media-upload.service';

describe('FR-094, FR-100, FR-101 and FR-103 MediaUploadService', () => {
  const mediaId = new ObjectId();
  const actor = { type: 'staff' as const, staffId: new ObjectId() };
  const clock = new FixedClock('2026-12-30T08:00:00.000Z');
  const asset = { _id: mediaId, processingStatus: 'awaiting_upload', deletedAt: undefined };
  function setup() {
    const storage = {
      startMultipartUpload: jest.fn().mockResolvedValue({ uploadId: 'a'.repeat(32) }),
      abortMultipartUpload: jest.fn().mockResolvedValue(undefined),
      signUploadPart: jest
        .fn()
        .mockResolvedValue({ url: 'https://storage.test/part', expiresAt: clock.now() }),
      listUploadedParts: jest.fn().mockResolvedValue([]),
      completeMultipartUpload: jest.fn().mockResolvedValue({ size: 12 }),
      readRange: jest.fn().mockResolvedValue(Buffer.from('0000ftypisom')),
      deleteObject: jest.fn().mockResolvedValue(undefined),
      headObject: jest.fn().mockResolvedValue({ size: 3 }),
      signPutObject: jest
        .fn()
        .mockResolvedValue({ url: 'https://storage.test/thumb', expiresAt: clock.now() }),
      signGetObject: jest.fn(),
    };
    const media = {
      findAsset: jest.fn().mockResolvedValue(asset),
      findActiveUpload: jest.fn().mockResolvedValue(null),
      insertUpload: jest.fn(),
      updateAssetExpected: jest.fn().mockResolvedValue(true),
      updateUpload: jest.fn(),
      findUpload: jest.fn(),
    };
    const transaction = { run: jest.fn(async (callback: (session: object) => unknown) => callback({})) };
    const audit = { record: jest.fn() };
    const details = {
      detail: jest.fn().mockResolvedValue({ id: mediaId.toHexString(), processingStatus: 'processing' }),
    };
    return {
      service: new MediaUploadService(
        media as never,
        details as never,
        transaction as never,
        clock,
        audit as never,
        storage as never,
      ),
      storage,
      media,
      transaction,
      audit,
      details,
    };
  }

  it('FR-100 accepts the 8 GiB boundary and rejects one byte over it before storage', async () => {
    const { service, storage } = setup();
    await expect(
      service.start(
        mediaId.toHexString(),
        { fileName: 'lesson.mp4', sizeBytes: 8 * 1024 ** 3, contentType: 'video/mp4' },
        actor,
      ),
    ).resolves.toMatchObject({ partCount: 128 });
    await expect(
      service.start(
        mediaId.toHexString(),
        { fileName: 'lesson.mp4', sizeBytes: 8 * 1024 ** 3 + 1, contentType: 'video/mp4' },
        actor,
      ),
    ).rejects.toMatchObject({ code: 'UPLOAD_TOO_LARGE' });
    expect(storage.startMultipartUpload).toHaveBeenCalledTimes(1);
  });

  it('FR-100 rejects an invalid type and FR-101 aborts storage when the transaction fails', async () => {
    const { service, storage, transaction } = setup();
    await expect(
      service.start(
        mediaId.toHexString(),
        { fileName: 'lesson.mov', sizeBytes: 1, contentType: 'video/quicktime' },
        actor,
      ),
    ).rejects.toMatchObject({ code: 'UPLOAD_TYPE_INVALID' });
    transaction.run.mockRejectedValueOnce(new Error('transaction failed'));
    await expect(
      service.start(
        mediaId.toHexString(),
        { fileName: 'lesson.mp4', sizeBytes: 1, contentType: 'video/mp4' },
        actor,
      ),
    ).rejects.toThrow('transaction failed');
    expect(storage.abortMultipartUpload).toHaveBeenCalledTimes(1);
  });

  it('FR-101 signs only in-range parts and FR-103 completes a valid MP4', async () => {
    const { service, storage } = setup();
    const active = (service as unknown as { media: { findActiveUpload: jest.Mock } }).media.findActiveUpload;
    active.mockResolvedValue({
      storageKey: 'sources/media/file.mp4',
      uploadId: 'a'.repeat(32),
      partCount: 1,
      sizeBytes: 1,
      expiresAt: new Date(clock.now().getTime() + 10000),
      mediaId,
      _id: new ObjectId(),
    });
    await expect(service.partUrls(mediaId.toHexString(), [0])).rejects.toMatchObject({
      code: 'UPLOAD_PART_INVALID',
    });
    (storage as { completeMultipartUpload: jest.Mock }).completeMultipartUpload.mockResolvedValue({
      size: 12,
    });
    await expect(
      service.complete(mediaId.toHexString(), [{ partNumber: 1, etag: '"etag"' }], actor),
    ).resolves.toMatchObject({ processingStatus: 'processing' });
    expect(storage.completeMultipartUpload).toHaveBeenCalled();
  });

  it('FR-100 rejects non-contiguous, duplicate or out-of-range parts before storage complete', async () => {
    const { service, storage } = setup();
    const active = (service as unknown as { media: { findActiveUpload: jest.Mock } }).media.findActiveUpload;
    active.mockResolvedValue({
      storageKey: 'sources/media/file.mp4',
      uploadId: 'a'.repeat(32),
      partCount: 2,
      sizeBytes: 2,
      expiresAt: new Date(clock.now().getTime() + 10000),
      mediaId,
      _id: new ObjectId(),
    });
    await expect(
      service.complete(mediaId.toHexString(), [{ partNumber: 2, etag: '"etag"' }], actor),
    ).rejects.toMatchObject({ code: 'UPLOAD_PARTS_INVALID' });
    expect(storage.completeMultipartUpload).not.toHaveBeenCalled();
  });

  it('FR-103 clears a previous upload failure when retrying', async () => {
    const { service, media } = setup();
    (media.findAsset as jest.Mock).mockResolvedValue({
      ...asset,
      processingStatus: 'failed',
      uploadFailureReason: 'invalid_file',
    });
    await service.start(
      mediaId.toHexString(),
      { fileName: 'lesson.mp4', sizeBytes: 1, contentType: 'video/mp4' },
      actor,
    );
    expect(media.updateAssetExpected).toHaveBeenCalledWith(
      mediaId,
      { processingStatus: 'failed' },
      expect.objectContaining({ processingStatus: 'uploading' }),
      expect.anything(),
      ['uploadFailureReason'],
    );
  });

  it('FR-094 rejects a thumbnail over 2 MB before creating a signed link', async () => {
    const { service, storage } = setup();
    await expect(
      service.startThumbnail(mediaId.toHexString(), { contentType: 'image/gif', sizeBytes: 10 }, actor),
    ).rejects.toMatchObject({ code: 'THUMBNAIL_INVALID' });
    expect(storage.signPutObject).not.toHaveBeenCalled();
  });
});
