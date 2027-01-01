import { Injectable, type OnModuleInit } from '@nestjs/common';
import { z } from 'zod';
import { Clock } from '../../core/clock/clock';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { OBJECT_STORAGE } from '../../platform/storage/storage.tokens';
import { Inject } from '@nestjs/common';
import type { ObjectStorage } from '../../platform/storage/object-storage';
import { JobRegistry } from '../../jobs/job-registry';
import { RecurringScheduler } from '../../jobs/scheduler';
import type { JobContext, JobDefinition, JobHandler } from '../../jobs/job.types';
import { AuditService } from '../audit/audit.service';
import { MediaRepository } from './media.repository';

export const mediaUploadExpiryDefinition: JobDefinition<{ day: string }> = {
  type: 'media.upload-expiry',
  payload: z.object({ day: z.string() }),
  maxAttempts: 3,
};

@Injectable()
export class MediaUploadExpiryJob implements JobHandler<{ day: string }> {
  definition = mediaUploadExpiryDefinition;
  constructor(
    private readonly media: MediaRepository,
    private readonly tx: TransactionRunner,
    private readonly clock: Clock,
    private readonly audit: AuditService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}
  async handle(_payload: { day: string }, _ctx: JobContext) {
    const due = await this.media.activeUploadsDue(this.clock.now());
    let expired = 0;
    for (const upload of due) {
      await this.storage.abortMultipartUpload(upload.storageKey, upload.uploadId);
      await this.tx.run(async (session) => {
        const current = await this.media.findUpload(upload._id, session);
        if (!current || current.status !== 'active') return;
        const asset = await this.media.findAsset(upload.mediaId, session);
        if (!asset) return;
        const next = asset.uploadFailureReason ? 'failed' : 'awaiting_upload';
        await this.media.updateAssetExpected(
          upload.mediaId,
          { processingStatus: 'uploading' },
          { processingStatus: next, updatedAt: this.clock.now() },
          session,
        );
        await this.media.updateUpload(
          upload._id,
          { status: 'active' },
          { status: 'expired', completedAt: this.clock.now() },
          session,
        );
        await this.audit.record(
          {
            action: 'media.upload_expire',
            actor: { type: 'system' },
            target: { type: 'media', id: upload.mediaId.toHexString() },
            metadata: {
              mediaId: upload.mediaId.toHexString(),
              sizeBytes: upload.sizeBytes,
              partCount: upload.partCount,
              reason: 'expired',
            },
          },
          session,
        );
        expired++;
      });
    }
    return { expired };
  }
}

@Injectable()
export class MediaUploadJobsModule implements OnModuleInit {
  constructor(
    private readonly registry: JobRegistry,
    private readonly scheduler: RecurringScheduler,
    private readonly job: MediaUploadExpiryJob,
  ) {}
  onModuleInit() {
    this.registry.register(this.job);
    this.scheduler.register({
      name: 'media.upload-expiry',
      kind: 'daily-ist',
      hour: 3,
      minute: 0,
      job: mediaUploadExpiryDefinition,
      payload: (day) => ({ day }),
    });
  }
}
