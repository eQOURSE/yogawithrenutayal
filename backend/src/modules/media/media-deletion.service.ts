import { Injectable } from '@nestjs/common';
import { ObjectId } from 'mongodb';
import { Clock } from '../../core/clock/clock';
import { IstCalendar } from '../../core/clock/ist-calendar';
import { parseObjectId } from '../../core/database/base-repository';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { AppError } from '../../core/errors/app-error';
import { AuditService } from '../audit/audit.service';
import { PremiereRepository } from '../premieres/premiere.repository';
import { MediaRepository } from './media.repository';
import { MediaService } from './media.service';

function notFound() {
  return new AppError('NOT_FOUND', 'Media record not found', 404);
}

@Injectable()
export class MediaDeletionService {
  constructor(
    private readonly media: MediaRepository,
    private readonly details: MediaService,
    private readonly premieres: PremiereRepository,
    private readonly transaction: TransactionRunner,
    private readonly clock: Clock,
    private readonly calendar: IstCalendar,
    private readonly audit: AuditService,
  ) {}

  delete(value: string, staffId: ObjectId) {
    const id = parseObjectId(value);
    if (!id) throw notFound();
    const now = this.clock.now();
    const today = this.calendar.istDayOf(now);

    return this.transaction.run(async (session) => {
      const existing = await this.media.findAsset(id, session);
      if (!existing) throw notFound();
      if (existing.deletedAt !== undefined) return this.details.detail(value, session);
      if (await this.media.findActiveUpload(id, session))
        throw new AppError('MEDIA_UPLOAD_IN_PROGRESS', 'Media upload is in progress', 409);

      const days = await this.premieres.upcomingDaysForMedia(id, today, session);
      if (days.length)
        throw new AppError('MEDIA_IN_USE', 'Media is scheduled for a current or future premiere', 409, {
          days,
        });
      const pick = await this.premieres.pick(today, session);
      if (pick?.mediaId.equals(id)) {
        throw new AppError('MEDIA_IN_USE', 'Media is today’s fallback pick', 409);
      }
      if ((await this.premieres.fallbackIds(session)).some((item) => item.equals(id))) {
        throw new AppError('MEDIA_IN_FALLBACK_LIST', 'Media is in the premiere fallback list', 409);
      }

      // TODO(Task 21): delete stored source and HLS objects (FR-105)
      await this.media.markDeleted(id, now, staffId, session);
      await this.audit.record(
        {
          action: 'media.delete',
          actor: { type: 'staff', staffId },
          target: { type: 'media', id: id.toHexString() },
          metadata: { mediaId: id.toHexString() },
        },
        session,
      );
      return this.details.detail(value, session);
    });
  }
}
