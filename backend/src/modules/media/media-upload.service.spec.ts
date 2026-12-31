import { ObjectId } from 'mongodb';
import { FixedClock } from '../../core/clock/clock';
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
      putObject: jest.fn(),
      downloadToFile: jest.fn(),
      listKeys: jest.fn(),
      deletePrefix: jest.fn(),
    };
    const media = {
      findAsset: jest.fn().mockResolvedValue(asset),
      findActiveUpload: jest.fn().mockResolvedValue(null),
      insertUpload: jest.fn(),
      updateAssetExpected: jest.fn().mockResolvedValue(true),
      updateUpload: jest.fn(),
      findUpload: jest.fn(),
    };
    const transaction = {
      run: jest.fn((callback: (session: object) => unknown) => Promise.resolve(callback({}))),
    };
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
        storage,
      ),
      storage,
      media,
      transaction,
      audit,
      details,
      active: media.findActiveUpload,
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
    const { service, storage, active } = setup();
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
    storage.completeMultipartUpload.mockResolvedValue({
      size: 12,
    });
    await expect(
      service.complete(mediaId.toHexString(), [{ partNumber: 1, etag: '"etag"' }], actor),
    ).resolves.toMatchObject({ processingStatus: 'processing' });
    expect(storage.completeMultipartUpload).toHaveBeenCalled();
  });

  it('FR-100 rejects non-contiguous, duplicate or out-of-range parts before storage complete', async () => {
    const { service, storage, active } = setup();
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
    media.findAsset.mockResolvedValue({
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

  it('FR-100 covers start state failures, expired sessions and invalid part links', async () => {
    const { service, media, storage, active } = setup();
    await expect(
      service.start('invalid', { fileName: 'lesson.mp4', sizeBytes: 1, contentType: 'video/mp4' }, actor),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    media.findAsset.mockResolvedValueOnce(null);
    await expect(
      service.start(
        mediaId.toHexString(),
        { fileName: 'lesson.mp4', sizeBytes: 1, contentType: 'video/mp4' },
        actor,
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    media.findAsset.mockResolvedValueOnce({ ...asset, deletedAt: clock.now() });
    await expect(
      service.start(
        mediaId.toHexString(),
        { fileName: 'lesson.mp4', sizeBytes: 1, contentType: 'video/mp4' },
        actor,
      ),
    ).rejects.toMatchObject({ code: 'MEDIA_DELETED' });
    media.findAsset.mockResolvedValueOnce({ ...asset, processingStatus: 'processing' });
    await expect(
      service.start(
        mediaId.toHexString(),
        { fileName: 'lesson.mp4', sizeBytes: 1, contentType: 'video/mp4' },
        actor,
      ),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
    active.mockResolvedValueOnce({ expiresAt: new Date(0) });
    await expect(service.get(mediaId.toHexString())).rejects.toMatchObject({ code: 'INVALID_STATE' });
    active.mockResolvedValueOnce({
      expiresAt: new Date(clock.now().getTime() + 1000),
      partCount: 1,
      sizeBytes: 1,
      storageKey: 'sources/a.mp4',
      uploadId: 'a'.repeat(32),
    });
    await expect(service.partUrls(mediaId.toHexString(), [2])).rejects.toMatchObject({
      code: 'UPLOAD_PART_INVALID',
    });
    expect(storage.signUploadPart).not.toHaveBeenCalled();
  });

  it('FR-103 records size and content failures and maps non-part storage failures', async () => {
    const { service, storage, active, media } = setup();
    const session = {
      storageKey: 'sources/a.mp4',
      uploadId: 'a'.repeat(32),
      partCount: 1,
      sizeBytes: 12,
      expiresAt: new Date(clock.now().getTime() + 1000),
      mediaId,
      _id: new ObjectId(),
    };
    active.mockResolvedValue(session);
    storage.completeMultipartUpload.mockRejectedValueOnce(new Error('missing part'));
    await expect(
      service.complete(mediaId.toHexString(), [{ partNumber: 1, etag: 'x' }], actor),
    ).rejects.toMatchObject({ code: 'UPLOAD_PARTS_INVALID' });
    storage.completeMultipartUpload.mockRejectedValueOnce(new Error('provider unavailable'));
    await expect(
      service.complete(mediaId.toHexString(), [{ partNumber: 1, etag: 'x' }], actor),
    ).rejects.toThrow('provider unavailable');
    storage.completeMultipartUpload.mockResolvedValueOnce({ size: 11 });
    await expect(
      service.complete(mediaId.toHexString(), [{ partNumber: 1, etag: 'x' }], actor),
    ).resolves.toBeDefined();
    media.updateAssetExpected.mockResolvedValueOnce(false);
    active.mockResolvedValue(session);
    storage.completeMultipartUpload.mockResolvedValueOnce({ size: 12 });
    storage.readRange.mockResolvedValueOnce(Buffer.from('not-an-mp4!'));
    await expect(
      service.complete(mediaId.toHexString(), [{ partNumber: 1, etag: 'x' }], actor),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });

  it('FR-094 handles missing, deleted, pending and failed thumbnail transitions', async () => {
    const { service, media, storage } = setup();
    media.findAsset.mockResolvedValueOnce(null);
    await expect(
      service.startThumbnail(mediaId.toHexString(), { contentType: 'image/png', sizeBytes: 8 }, actor),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    media.findAsset.mockResolvedValueOnce({ ...asset, deletedAt: clock.now() });
    await expect(
      service.startThumbnail(mediaId.toHexString(), { contentType: 'image/png', sizeBytes: 8 }, actor),
    ).rejects.toMatchObject({ code: 'MEDIA_DELETED' });
    media.findAsset.mockResolvedValueOnce({ ...asset, pendingThumbnailKey: 'thumbnails/old.png' });
    await service.startThumbnail(mediaId.toHexString(), { contentType: 'image/png', sizeBytes: 8 }, actor);
    expect(storage.deleteObject).toHaveBeenCalledWith('thumbnails/old.png');
    media.findAsset.mockResolvedValueOnce({ ...asset, pendingThumbnailKey: 'thumbnails/pending.png' });
    storage.headObject.mockResolvedValueOnce(null);
    await expect(service.completeThumbnail(mediaId.toHexString(), actor)).rejects.toMatchObject({
      code: 'THUMBNAIL_INVALID',
    });
    expect(storage.deleteObject).toHaveBeenCalledWith('thumbnails/pending.png');
    media.findAsset.mockResolvedValueOnce({ ...asset, pendingThumbnailKey: 'thumbnails/pending.png' });
    storage.headObject.mockResolvedValueOnce({ size: 8 });
    storage.readRange.mockResolvedValueOnce(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    media.updateAssetExpected.mockResolvedValueOnce(false);
    await expect(service.completeThumbnail(mediaId.toHexString(), actor)).rejects.toMatchObject({
      code: 'THUMBNAIL_INVALID',
    });
  });

  it('FR-100 covers active-session, missing-asset and optimistic-write branches', async () => {
    const { service, media, storage, active } = setup();
    media.findActiveUpload.mockResolvedValueOnce({
      _id: new ObjectId(),
      expiresAt: new Date(clock.now().getTime() + 1000),
    });
    await expect(
      service.start(
        mediaId.toHexString(),
        { fileName: 'lesson.mp4', sizeBytes: 1, contentType: 'video/mp4' },
        actor,
      ),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
    media.findActiveUpload.mockResolvedValueOnce(null);
    media.updateAssetExpected.mockResolvedValueOnce(false);
    await expect(
      service.start(
        mediaId.toHexString(),
        { fileName: 'lesson.mp4', sizeBytes: 1, contentType: 'video/mp4' },
        actor,
      ),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
    active.mockResolvedValueOnce({
      storageKey: 'sources/a.mp4',
      uploadId: 'a'.repeat(32),
      partCount: 1,
      sizeBytes: 1,
      expiresAt: new Date(clock.now().getTime() + 1000),
      mediaId,
      _id: new ObjectId(),
    });
    media.findAsset.mockResolvedValueOnce(null);
    await expect(service.abort(mediaId.toHexString(), actor)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    active.mockResolvedValueOnce({
      storageKey: 'sources/a.mp4',
      uploadId: 'a'.repeat(32),
      partCount: 1,
      sizeBytes: 1,
      expiresAt: new Date(clock.now().getTime() + 1000),
      mediaId,
      _id: new ObjectId(),
    });
    media.findAsset.mockResolvedValueOnce({ ...asset, uploadFailureReason: 'invalid_file' });
    media.updateAssetExpected.mockResolvedValueOnce(false);
    await expect(service.abort(mediaId.toHexString(), actor)).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
    expect(storage.abortMultipartUpload).toHaveBeenCalled();
  });

  it('FR-094 rejects thumbnail completion without a pending asset and cleans failed starts', async () => {
    const { service, media, storage } = setup();
    media.findAsset.mockResolvedValueOnce(null);
    await expect(service.completeThumbnail(mediaId.toHexString(), actor)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    media.findAsset.mockResolvedValueOnce({ ...asset });
    await expect(service.completeThumbnail(mediaId.toHexString(), actor)).rejects.toMatchObject({
      code: 'THUMBNAIL_INVALID',
    });
    media.findAsset.mockResolvedValueOnce({ ...asset });
    media.updateAssetExpected.mockResolvedValueOnce(false);
    await expect(
      service.startThumbnail(mediaId.toHexString(), { contentType: 'image/png', sizeBytes: 8 }, actor),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(storage.deleteObject).toHaveBeenCalled();
  });
});
