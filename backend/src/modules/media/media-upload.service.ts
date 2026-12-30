import { Inject, Injectable } from '@nestjs/common';
import { MongoServerError, ObjectId } from 'mongodb';
import { randomBytes } from 'node:crypto';
import { Clock } from '../../core/clock/clock';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { AppError } from '../../core/errors/app-error';
import { OBJECT_STORAGE } from '../../platform/storage/storage.tokens';
import type { ObjectStorage } from '../../platform/storage/object-storage';
import { AuditService } from '../audit/audit.service';
import { MediaRepository } from './media.repository';
import type { MediaAsset, MediaUpload } from './media.types';
import { MediaService } from './media.service';

const MAX_SOURCE = 8 * 1024 ** 3;
const PART_SIZE = 64 * 1024 ** 2;
const PART_LINK_SECONDS = 15 * 60;
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const READ_LINK_SECONDS = 10 * 60;
type Actor = { type: 'staff'; staffId: ObjectId } | { type: 'system' };

function parseId(value: string) {
  const id = ObjectId.isValid(value) && /^[a-f0-9]{24}$/.test(value) ? new ObjectId(value) : null;
  if (!id) throw new AppError('NOT_FOUND', 'Media record not found', 404);
  return id;
}
function invalidState() {
  return new AppError('INVALID_STATE', 'Media is not available for this upload action', 409);
}
function mediaDeleted() {
  return new AppError('MEDIA_DELETED', 'Deleted media cannot be uploaded', 409);
}
function safeName(value: string) {
  return value
    .replace(/[\u0000-\u001f]/g, '')
    .trim()
    .slice(0, 200);
}
function key(mediaId: ObjectId, extension: string) {
  return `${extension === 'mp4' ? 'sources' : 'thumbnails'}/${mediaId.toHexString()}/${randomBytes(16).toString('hex')}.${extension}`;
}
function validateParts(parts: { partNumber: number; etag: string }[], partCount: number) {
  if (
    parts.length !== partCount ||
    parts.some(
      (part) => !Number.isInteger(part.partNumber) || part.partNumber < 1 || part.partNumber > partCount,
    ) ||
    new Set(parts.map((part) => part.partNumber)).size !== parts.length ||
    parts.some((part, index) => part.partNumber !== index + 1)
  )
    throw new AppError('UPLOAD_PARTS_INVALID', 'Upload parts are invalid', 422);
}

@Injectable()
export class MediaUploadService {
  constructor(
    private readonly media: MediaRepository,
    private readonly details: MediaService,
    private readonly transaction: TransactionRunner,
    private readonly clock: Clock,
    private readonly audit: AuditService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  async start(
    value: string,
    input: { fileName: string; sizeBytes: number; contentType: string },
    actor: Actor,
  ) {
    if (!Number.isInteger(input.sizeBytes) || input.sizeBytes < 1 || input.sizeBytes > MAX_SOURCE)
      throw new AppError('UPLOAD_TOO_LARGE', 'Upload size is outside the allowed range', 422);
    if (input.contentType !== 'video/mp4' || !/\.mp4$/i.test(input.fileName))
      throw new AppError('UPLOAD_TYPE_INVALID', 'Only MP4 uploads are allowed', 422);
    const mediaId = parseId(value);
    const uploadKey = key(mediaId, 'mp4');
    const storageUpload = await this.storage.startMultipartUpload(uploadKey, 'video/mp4');
    const now = this.clock.now();
    const session: MediaUpload = {
      _id: new ObjectId(),
      mediaId,
      kind: 'source',
      storageKey: uploadKey,
      uploadId: storageUpload.uploadId,
      fileName: safeName(input.fileName),
      sizeBytes: input.sizeBytes,
      partSize: PART_SIZE,
      partCount: Math.ceil(input.sizeBytes / PART_SIZE),
      status: 'active',
      createdAt: now,
      createdBy: actor.type === 'staff' ? actor.staffId : new ObjectId(),
      expiresAt: new Date(now.getTime() + SESSION_SECONDS * 1000),
    };
    try {
      await this.transaction.run(async (dbSession) => {
        const asset = await this.media.findAsset(mediaId, dbSession);
        if (!asset) throw new AppError('NOT_FOUND', 'Media record not found', 404);
        if (asset.deletedAt) throw mediaDeleted();
        if (asset.processingStatus !== 'awaiting_upload' && asset.processingStatus !== 'failed')
          throw invalidState();
        if (await this.media.findActiveUpload(mediaId, dbSession)) throw invalidState();
        if (
          !(await this.media.updateAssetExpected(
            mediaId,
            { processingStatus: asset.processingStatus },
            { processingStatus: 'uploading', updatedAt: now },
            dbSession,
            ['uploadFailureReason'],
          ))
        )
          throw invalidState();
        await this.media.insertUpload(session, dbSession);
        await this.audit.record(
          {
            action: 'media.upload_start',
            actor,
            target: { type: 'media', id: mediaId.toHexString() },
            metadata: {
              mediaId: mediaId.toHexString(),
              sizeBytes: input.sizeBytes,
              partCount: session.partCount,
            },
          },
          dbSession,
        );
      });
    } catch (error) {
      await this.storage.abortMultipartUpload(uploadKey, storageUpload.uploadId).catch(() => undefined);
      if (error instanceof MongoServerError && error.code === 11000) throw invalidState();
      throw error;
    }
    return {
      id: session._id.toHexString(),
      partSize: session.partSize,
      partCount: session.partCount,
      expiresAt: session.expiresAt.toISOString(),
    };
  }

  private async active(value: string) {
    const id = parseId(value);
    const session = await this.transaction.run((dbSession) => this.media.findActiveUpload(id, dbSession));
    if (!session) throw new AppError('NOT_FOUND', 'Active upload not found', 404);
    if (session.expiresAt <= this.clock.now()) throw invalidState();
    return session;
  }

  async get(value: string) {
    const session = await this.active(value);
    const uploadedParts = await this.storage.listUploadedParts(session.storageKey, session.uploadId);
    return {
      id: session._id.toHexString(),
      partSize: session.partSize,
      partCount: session.partCount,
      expiresAt: session.expiresAt.toISOString(),
      uploadedParts,
    };
  }

  async partUrls(value: string, numbers: number[]) {
    const session = await this.active(value);
    if (numbers.some((part) => part < 1 || part > session.partCount))
      throw new AppError('UPLOAD_PART_INVALID', 'Upload part is out of range', 400);
    const parts = await Promise.all(
      numbers.map(async (partNumber) => ({
        partNumber,
        ...(await this.storage.signUploadPart(
          session.storageKey,
          session.uploadId,
          partNumber,
          partNumber === session.partCount
            ? session.sizeBytes - PART_SIZE * (session.partCount - 1)
            : PART_SIZE,
          PART_LINK_SECONDS,
        )),
      })),
    );
    return { parts: parts.map((part) => ({ ...part, expiresAt: part.expiresAt.toISOString() })) };
  }

  async complete(value: string, parts: { partNumber: number; etag: string }[], actor: Actor) {
    const mediaId = parseId(value);
    const session = await this.transaction.run((dbSession) =>
      this.media.findActiveUpload(mediaId, dbSession),
    );
    if (!session) {
      const asset = await this.media.findAsset(mediaId, undefined as never);
      if (!asset) throw new AppError('NOT_FOUND', 'Media record not found', 404);
      return this.details.detail(value);
    }
    validateParts(parts, session.partCount);
    let result: { size: number };
    try {
      result = await this.storage.completeMultipartUpload(session.storageKey, session.uploadId, parts);
    } catch (error) {
      if (error instanceof Error && /missing|etag|part/i.test(error.message))
        throw new AppError('UPLOAD_PARTS_INVALID', 'Upload parts are invalid', 422);
      throw error;
    }
    let reason: 'invalid_file' | 'size_mismatch' | undefined;
    if (result.size !== session.sizeBytes) reason = 'size_mismatch';
    else {
      const header = await this.storage.readRange(session.storageKey, 0, 11);
      const brand = header.subarray(8, 12).toString('ascii');
      if (
        header.length < 12 ||
        header.subarray(4, 8).toString('ascii') !== 'ftyp' ||
        !['isom', 'iso2', 'iso4', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'dash', 'M4V '].includes(brand)
      )
        reason = 'invalid_file';
    }
    if (reason) await this.storage.deleteObject(session.storageKey);
    await this.transaction.run(async (dbSession) => {
      const asset = await this.media.findAsset(mediaId, dbSession);
      if (!asset) throw new AppError('NOT_FOUND', 'Media record not found', 404);
      if (reason) {
        if (
          !(await this.media.updateAssetExpected(
            mediaId,
            { processingStatus: 'uploading' },
            { processingStatus: 'failed', uploadFailureReason: reason, updatedAt: this.clock.now() },
            dbSession,
          ))
        )
          throw invalidState();
        await this.audit.record(
          {
            action: 'media.upload_fail',
            actor,
            target: { type: 'media', id: mediaId.toHexString() },
            metadata: {
              mediaId: mediaId.toHexString(),
              sizeBytes: session.sizeBytes,
              partCount: session.partCount,
              reason,
            },
          },
          dbSession,
        );
      } else {
        if (
          !(await this.media.updateAssetExpected(
            mediaId,
            { processingStatus: 'uploading' },
            {
              processingStatus: 'processing',
              sourceKey: session.storageKey,
              sourceSizeBytes: session.sizeBytes,
              updatedAt: this.clock.now(),
            },
            dbSession,
          ))
        )
          throw invalidState();
        await this.audit.record(
          {
            action: 'media.upload_complete',
            actor,
            target: { type: 'media', id: mediaId.toHexString() },
            metadata: {
              mediaId: mediaId.toHexString(),
              sizeBytes: session.sizeBytes,
              partCount: session.partCount,
            },
          },
          dbSession,
        );
      }
      await this.media.updateUpload(
        session._id,
        { status: 'active' },
        { status: 'completed', completedAt: this.clock.now() },
        dbSession,
      );
    });
    // TODO(Task 21): enqueue the encode job
    return this.details.detail(value);
  }

  async abort(value: string, actor: Actor) {
    const session = await this.active(value);
    await this.storage.abortMultipartUpload(session.storageKey, session.uploadId);
    await this.transaction.run(async (dbSession) => {
      const asset = await this.media.findAsset(session.mediaId, dbSession);
      if (!asset) throw new AppError('NOT_FOUND', 'Media record not found', 404);
      const next = asset.uploadFailureReason ? 'failed' : 'awaiting_upload';
      if (
        !(await this.media.updateAssetExpected(
          session.mediaId,
          { processingStatus: 'uploading' },
          { processingStatus: next, updatedAt: this.clock.now() },
          dbSession,
        ))
      )
        throw invalidState();
      await this.media.updateUpload(
        session._id,
        { status: 'active' },
        { status: 'aborted', completedAt: this.clock.now() },
        dbSession,
      );
      await this.audit.record(
        {
          action: 'media.upload_abort',
          actor,
          target: { type: 'media', id: session.mediaId.toHexString() },
          metadata: {
            mediaId: session.mediaId.toHexString(),
            sizeBytes: session.sizeBytes,
            partCount: session.partCount,
          },
        },
        dbSession,
      );
    });
    return this.details.detail(value);
  }

  async startThumbnail(value: string, input: { contentType: string; sizeBytes: number }, actor: Actor) {
    if (
      !['image/jpeg', 'image/png'].includes(input.contentType) ||
      input.sizeBytes < 1 ||
      input.sizeBytes > 2 * 1024 * 1024
    )
      throw new AppError('THUMBNAIL_INVALID', 'Thumbnail must be a JPG or PNG up to 2 MB', 422);
    const mediaId = parseId(value);
    const thumbnailKey = key(mediaId, input.contentType === 'image/jpeg' ? 'jpg' : 'png');
    const signed = await this.storage.signPutObject(
      thumbnailKey,
      input.contentType,
      2 * 1024 * 1024,
      PART_LINK_SECONDS,
    );
    let previousPending: string | undefined;
    try {
      await this.transaction.run(async (session) => {
        const asset = await this.media.findAsset(mediaId, session);
        if (!asset) throw new AppError('NOT_FOUND', 'Media record not found', 404);
        if (asset.deletedAt) throw mediaDeleted();
        previousPending = asset.pendingThumbnailKey;
        if (
          !(await this.media.updateAssetExpected(
            mediaId,
            {},
            { pendingThumbnailKey: thumbnailKey, updatedAt: this.clock.now() },
            session,
          ))
        )
          throw new AppError('NOT_FOUND', 'Media record not found', 404);
      });
    } catch (error) {
      await this.storage.deleteObject(thumbnailKey).catch(() => undefined);
      throw error;
    }
    if (previousPending && previousPending !== thumbnailKey) await this.storage.deleteObject(previousPending);
    return { url: signed.url, expiresAt: signed.expiresAt.toISOString() };
  }

  async completeThumbnail(value: string, actor: Actor) {
    const mediaId = parseId(value);
    const asset = await this.transaction.run((session) => this.media.findAsset(mediaId, session));
    if (!asset) throw new AppError('NOT_FOUND', 'Media record not found', 404);
    if (!asset.pendingThumbnailKey)
      throw new AppError('THUMBNAIL_INVALID', 'No thumbnail upload is pending', 422);
    const info = await this.storage.headObject(asset.pendingThumbnailKey);
    let valid = !!info && info.size <= 2 * 1024 * 1024;
    if (valid) {
      const magic = await this.storage.readRange(asset.pendingThumbnailKey, 0, 7);
      valid =
        magic.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ||
        magic.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    }
    const old = asset.thumbnailKey;
    if (!valid) {
      await this.storage.deleteObject(asset.pendingThumbnailKey);
      await this.transaction.run((session) =>
        this.media.updateAssetExpected(
          mediaId,
          { pendingThumbnailKey: asset.pendingThumbnailKey },
          { updatedAt: this.clock.now() },
          session,
          ['pendingThumbnailKey'],
        ),
      );
      throw new AppError('THUMBNAIL_INVALID', 'Thumbnail content is invalid', 422);
    }
    await this.transaction.run(async (session) => {
      if (
        !(await this.media.updateAssetExpected(
          mediaId,
          { pendingThumbnailKey: asset.pendingThumbnailKey },
          {
            thumbnailKey: asset.pendingThumbnailKey,
            updatedAt: this.clock.now(),
          },
          session,
          ['pendingThumbnailKey'],
        ))
      )
        throw new AppError('THUMBNAIL_INVALID', 'Thumbnail upload changed', 422);
      await this.audit.record(
        {
          action: 'media.thumbnail_set',
          actor,
          target: { type: 'media', id: mediaId.toHexString() },
          metadata: { mediaId: mediaId.toHexString() },
        },
        session,
      );
    });
    if (old && old !== asset.pendingThumbnailKey) await this.storage.deleteObject(old);
    return this.details.detail(value);
  }
}
