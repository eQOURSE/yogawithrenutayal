import { Inject, Injectable, Logger } from '@nestjs/common';
import { MongoServerError, ObjectId, type ClientSession } from 'mongodb';
import { Clock } from '../../core/clock/clock';
import { IstCalendar, type IstDay } from '../../core/clock/ist-calendar';
import { parseObjectId } from '../../core/database/base-repository';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { AppError } from '../../core/errors/app-error';
import { AuditService, type AuditRecordInput } from '../audit/audit.service';
import { MediaRepository } from '../media/media.repository';
import type { MediaAsset, MediaReferences } from '../media/media.types';
import { PremiereRepository, type PremiereDay } from './premiere.repository';
import {
  ADMIN_RANGE_DAYS,
  ADVANCE_DAYS,
  type PremiereRangeDto,
  type SchedulePremiereDto,
} from './premiere.schemas';
import { STUDENT_ENTITLEMENT, type StudentEntitlement } from './student-entitlement';

export interface PremiereActor {
  staffId: ObjectId;
  audit: AuditRecordInput['actor'];
}

function notFound(): AppError {
  return new AppError('NOT_FOUND', 'Premiere day was not found', 404);
}

function invalid(message: string): AppError {
  return new AppError('VALIDATION_FAILED', message, 400);
}

function taken(days: IstDay[]): AppError {
  return new AppError('PREMIERE_DAY_TAKEN', 'A premiere is already scheduled', 409, { days });
}

function notPlayable(details: { days: IstDay[] } | { mediaIds: string[] }): AppError {
  return new AppError('MEDIA_NOT_PLAYABLE', 'Playable media is required', 422, details);
}

function unavailable(): AppError {
  return new AppError('PREMIERE_UNAVAILABLE', 'Today’s premiere is unavailable', 404);
}

function isDuplicate(error: unknown, field: string): boolean {
  return (
    error instanceof MongoServerError &&
    error.code === 11000 &&
    Boolean((error.keyPattern as Record<string, unknown> | undefined)?.[field])
  );
}

function adminMedia(asset: MediaAsset) {
  return { id: asset._id.toHexString(), title: asset.title, processingStatus: asset.processingStatus };
}

function adminDay(day: PremiereDay, media: MediaAsset) {
  return {
    istDay: day.istDay,
    status: day.status,
    media: { ...adminMedia(media), deleted: media.deletedAt !== undefined },
  };
}

@Injectable()
export class PremiereService {
  private readonly logger = new Logger(PremiereService.name);

  constructor(
    private readonly repository: PremiereRepository,
    private readonly media: MediaRepository,
    private readonly transaction: TransactionRunner,
    private readonly clock: Clock,
    private readonly calendar: IstCalendar,
    private readonly audit: AuditService,
    @Inject(STUDENT_ENTITLEMENT) private readonly entitlement: StudentEntitlement,
  ) {}

  async list(query: PremiereRangeDto) {
    const today = this.calendar.istDayOf(this.clock.now());
    const from = query.from === undefined ? today : this.parseDay(query.from, false);
    const to = query.to === undefined ? this.calendar.addIstDays(today, 30) : this.parseDay(query.to, false);
    if (to < from || to > this.calendar.addIstDays(from, ADMIN_RANGE_DAYS - 1)) {
      throw invalid('Invalid premiere date range');
    }

    return this.transaction.run(async (session) => {
      const days = await this.repository.listDays(from, to, query.includeCancelled, session);
      const assets = await this.assetsById(
        days.map((day) => day.mediaId),
        session,
      );
      return days.map((day) => {
        const media = assets.get(day.mediaId.toHexString());
        if (!media) throw new AppError('MEDIA_REFERENCE_MISSING', 'Premiere media could not be loaded', 500);
        return adminDay(day, media);
      });
    });
  }

  async schedule(input: SchedulePremiereDto, actor: PremiereActor) {
    const [created] = await this.bulk([input], actor);
    return created!;
  }

  bulk(inputs: SchedulePremiereDto[], actor: PremiereActor) {
    const now = this.clock.now();
    const today = this.calendar.istDayOf(now);
    const latest = this.calendar.addIstDays(today, ADVANCE_DAYS);
    const requested = inputs.map(({ istDay, mediaId }) => {
      const day = this.mutableDay(istDay, today, false);
      if (day > latest)
        throw new AppError('PREMIERE_DAY_OUT_OF_RANGE', 'Premiere day exceeds the schedule horizon', 422);
      return { day, mediaId: parseObjectId(mediaId) };
    });
    const malformed = requested.filter(({ mediaId }) => !mediaId);
    if (malformed.length) throw notPlayable({ days: malformed.map(({ day }) => day) });

    return this.transaction.run(async (session) => {
      const existing = await this.repository.scheduled(
        requested.map(({ day }) => day),
        session,
      );
      if (existing.length) throw taken(existing.map(({ istDay }) => istDay));

      const locked = new Map<string, MediaAsset | null>();
      for (const { mediaId } of requested) {
        const id = mediaId!.toHexString();
        if (!locked.has(id)) locked.set(id, await this.media.lockPlayable(mediaId!, session));
      }
      const unavailableDays = requested.filter(({ mediaId }) => !locked.get(mediaId!.toHexString()));
      if (unavailableDays.length) throw notPlayable({ days: unavailableDays.map(({ day }) => day) });

      const created = [];
      for (const { day, mediaId } of requested) {
        const premiere: PremiereDay = {
          _id: new ObjectId(),
          istDay: day,
          mediaId: mediaId!,
          status: 'scheduled',
          createdAt: now,
          createdBy: actor.staffId,
          updatedAt: now,
          updatedBy: actor.staffId,
        };
        try {
          await this.repository.insertDay(premiere, session);
        } catch (error) {
          if (isDuplicate(error, 'istDay')) throw taken([day]);
          throw error;
        }
        await this.recordDayChange(
          'premiere.schedule',
          premiere,
          today,
          actor,
          { mediaId: mediaId!.toHexString() },
          session,
        );
        created.push(adminDay(premiere, locked.get(mediaId!.toHexString())!));
      }
      return created;
    });
  }

  replace(value: string, mediaId: string, actor: PremiereActor) {
    const now = this.clock.now();
    const today = this.calendar.istDayOf(now);
    const istDay = this.mutableDay(value, today, true);
    const id = parseObjectId(mediaId);
    if (!id) throw notPlayable({ days: [istDay] });

    return this.transaction.run(async (session) => {
      const [existing] = await this.repository.scheduled([istDay], session);
      if (!existing) throw notFound();
      if (existing.mediaId.equals(id)) return this.describeDay(existing, session);

      const media = await this.media.lockPlayable(id, session);
      if (!media) throw notPlayable({ days: [istDay] });
      const updated = { ...existing, mediaId: id, updatedAt: now, updatedBy: actor.staffId };
      await this.repository.updateDay(updated, session);
      await this.recordDayChange(
        'premiere.replace',
        updated,
        today,
        actor,
        {
          oldMediaId: existing.mediaId.toHexString(),
          newMediaId: id.toHexString(),
        },
        session,
      );
      return adminDay(updated, media);
    });
  }

  cancel(value: string, actor: PremiereActor) {
    const now = this.clock.now();
    const today = this.calendar.istDayOf(now);
    const istDay = this.mutableDay(value, today, true);

    return this.transaction.run(async (session) => {
      const [existing] = await this.repository.scheduled([istDay], session);
      if (!existing) {
        const cancelled = await this.repository.cancelled(istDay, session);
        if (!cancelled) throw notFound();
        return this.describeDay(cancelled, session);
      }

      const updated: PremiereDay = {
        ...existing,
        status: 'cancelled',
        updatedAt: now,
        updatedBy: actor.staffId,
        cancelledAt: now,
        cancelledBy: actor.staffId,
      };
      await this.repository.updateDay(updated, session);
      await this.recordDayChange(
        'premiere.cancel',
        updated,
        today,
        actor,
        { mediaId: existing.mediaId.toHexString() },
        session,
      );
      return this.describeDay(updated, session);
    });
  }

  fallback() {
    const today = this.calendar.istDayOf(this.clock.now());
    return this.transaction.run(async (session) => {
      const ids = await this.repository.fallbackIds(session);
      return this.describeFallback(ids, today, session);
    });
  }

  async updateFallback(values: string[], actor: PremiereActor) {
    const now = this.clock.now();
    const today = this.calendar.istDayOf(now);
    const parsed = values.map(parseObjectId);
    const malformed = values.filter((_, index) => !parsed[index]);
    if (malformed.length) throw notPlayable({ mediaIds: malformed });
    const ids = parsed as ObjectId[];

    const update = () =>
      this.transaction.run(async (session) => {
        const current = await this.repository.fallbackIds(session);
        const changed = current.length !== ids.length || current.some((id, index) => !id.equals(ids[index]));
        if (changed) {
          const invalidIds = [];
          for (const id of ids) {
            if (!(await this.media.lockPlayable(id, session))) invalidIds.push(id.toHexString());
          }
          if (invalidIds.length) throw notPlayable({ mediaIds: invalidIds });
          await this.repository.setFallback(ids, now, actor.staffId, session);
          await this.audit.record(
            {
              action: 'premiere_fallback.update',
              actor: actor.audit,
              target: { type: 'premiere_fallback', id: 'default' },
              metadata: { listLength: ids.length },
            },
            session,
          );
        }
        return { changed, response: await this.describeFallback(ids, today, session) };
      });

    try {
      return await update();
    } catch (error) {
      if (!isDuplicate(error, '_id')) throw error;
      return update();
    }
  }

  async today(studentId: string) {
    const now = this.clock.now();
    if (!(await this.entitlement.hasActiveSubscription(studentId, now))) {
      throw new AppError('SUBSCRIPTION_REQUIRED', 'An active subscription is required', 403);
    }
    const istDay = this.calendar.istDayOf(now);
    const endsAt = this.calendar.nextIstMidnight(now).toISOString();

    const resolve = () =>
      this.transaction.run(async (session) => {
        const revision = await this.repository.revision(istDay, session);
        const [scheduled] = await this.repository.scheduled([istDay], session);
        if (scheduled) {
          const asset = await this.playableDetail(scheduled.mediaId, session);
          if (asset) return this.studentResponse(istDay, revision, endsAt, 'scheduled', asset);
          this.logger.warn({
            message: 'Scheduled premiere media is not playable',
            premiereId: scheduled._id.toHexString(),
            mediaId: scheduled.mediaId.toHexString(),
          });
        }
        const pick = await this.repository.pick(istDay, session);
        const asset = pick
          ? await this.playableDetail(pick.mediaId, session)
          : await this.pickFallback(istDay, now, session);
        if (!asset) throw unavailable();
        return this.studentResponse(istDay, revision, endsAt, 'fallback', asset);
      });

    try {
      return await resolve();
    } catch (error) {
      if (!isDuplicate(error, 'istDay')) throw error;
      // The losing transaction gets a fresh snapshot and reads the winning pick.
      return resolve();
    }
  }

  private async pickFallback(istDay: IstDay, now: Date, session: ClientSession) {
    const ids = await this.repository.fallbackIds(session);
    if (!ids.length) return null;
    const previous = await this.repository.earlierPick(istDay, session);
    let start = 0;
    if (previous) {
      const index = ids.findIndex((id) => id.equals(previous.mediaId));
      start = (index < 0 ? previous.listIndex : index + 1) % ids.length;
    }
    for (let offset = 0; offset < ids.length; offset++) {
      const listIndex = (start + offset) % ids.length;
      const mediaId = ids[listIndex]!;
      const asset = await this.playableDetail(mediaId, session);
      if (!asset || !(await this.media.lockPlayable(mediaId, session))) continue;
      await this.repository.insertPick(
        { _id: new ObjectId(), istDay, mediaId, listIndex, pickedAt: now },
        session,
      );
      return asset;
    }
    return null;
  }

  private async playableDetail(id: ObjectId, session: ClientSession) {
    const asset = await this.media.detail(id, session);
    return asset?.processingStatus === 'ready' && asset.deletedAt === undefined ? asset : null;
  }

  private studentResponse(
    istDay: IstDay,
    revision: number,
    endsAt: string,
    source: 'scheduled' | 'fallback',
    asset: MediaAsset & MediaReferences,
  ) {
    return {
      istDay,
      revision,
      source,
      endsAt,
      media: {
        id: asset._id.toHexString(),
        title: asset.title,
        description: asset.description,
        category: { name: asset.category.name },
        difficulty: { name: asset.difficulty.name },
        instructorName: asset.instructorName,
        durationSeconds: asset.durationSeconds,
      },
    };
  }

  private async describeDay(day: PremiereDay, session: ClientSession) {
    const asset = await this.media.findAsset(day.mediaId, session);
    if (!asset) throw new AppError('MEDIA_REFERENCE_MISSING', 'Premiere media could not be loaded', 500);
    return adminDay(day, asset);
  }

  private async describeFallback(ids: ObjectId[], today: IstDay, session: ClientSession) {
    const pick = await this.repository.pick(today, session);
    const assets = await this.assetsById(pick ? [...ids, pick.mediaId] : ids, session);
    const items = ids
      .map((id) => assets.get(id.toHexString()))
      .filter((asset) => asset !== undefined)
      .map(adminMedia);
    const picked = pick && assets.get(pick.mediaId.toHexString());
    return { items, ...(picked ? { todayPick: { istDay: today, media: adminMedia(picked) } } : {}) };
  }

  private async assetsById(ids: ObjectId[], session: ClientSession) {
    const assets = await this.media.findAssets(ids, session);
    return new Map(assets.map((asset) => [asset._id.toHexString(), asset]));
  }

  private parseDay(value: string, path: boolean): IstDay {
    try {
      return this.calendar.parseIstDay(value);
    } catch {
      throw path ? notFound() : invalid('Invalid IST day');
    }
  }

  private mutableDay(value: string, today: IstDay, path: boolean): IstDay {
    const day = this.parseDay(value, path);
    if (day < today) throw new AppError('PREMIERE_DAY_LOCKED', 'Past premiere days cannot change', 409);
    return day;
  }

  private async recordDayChange(
    action: 'premiere.schedule' | 'premiere.replace' | 'premiere.cancel',
    premiere: PremiereDay,
    today: IstDay,
    actor: PremiereActor,
    ids: Record<string, string>,
    session: ClientSession,
  ) {
    if (premiere.istDay === today) {
      // TODO(Task 23/24): pause devices playing an older revision (owner decision)
      await this.repository.incrementRevision(today, premiere.updatedAt, session);
    }
    await this.audit.record(
      {
        action,
        actor: actor.audit,
        target: { type: 'premiere_day', id: premiere._id.toHexString() },
        metadata: { istDay: premiere.istDay, ...ids },
      },
      session,
    );
  }
}
