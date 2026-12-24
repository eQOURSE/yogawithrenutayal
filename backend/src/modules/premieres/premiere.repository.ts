import { Inject, Injectable } from '@nestjs/common';
import { Db, ObjectId, type ClientSession, type Filter } from 'mongodb';
import type { IstDay } from '../../core/clock/ist-calendar';
import { MONGO_DB } from '../../core/database/mongo.tokens';
import { AppError } from '../../core/errors/app-error';

export interface PremiereDay {
  _id: ObjectId;
  istDay: IstDay;
  mediaId: ObjectId;
  status: 'scheduled' | 'cancelled';
  createdAt: Date;
  createdBy: ObjectId;
  updatedAt: Date;
  updatedBy: ObjectId;
  cancelledAt?: Date;
  cancelledBy?: ObjectId;
}

interface PremiereRevision {
  _id: IstDay;
  revision: number;
  updatedAt: Date;
}

interface FallbackList {
  _id: 'default';
  mediaIds: ObjectId[];
  updatedAt: Date;
  updatedBy: ObjectId;
}

export interface FallbackPick {
  _id: ObjectId;
  istDay: IstDay;
  mediaId: ObjectId;
  listIndex: number;
  pickedAt: Date;
}

export const premiereCollections = {
  days: 'premiere_days',
  revisions: 'premiere_revisions',
  fallback: 'premiere_fallback',
  picks: 'premiere_fallback_picks',
} as const;

function requireWrite(ok: boolean): void {
  if (!ok) throw new AppError('PREMIERE_WRITE_FAILED', 'Premiere write did not complete', 500);
}

@Injectable()
export class PremiereRepository {
  constructor(@Inject(MONGO_DB) private readonly db: Db) {}

  private get days() {
    return this.db.collection<PremiereDay>(premiereCollections.days);
  }
  private get revisions() {
    return this.db.collection<PremiereRevision>(premiereCollections.revisions);
  }
  private get fallback() {
    return this.db.collection<FallbackList>(premiereCollections.fallback);
  }
  private get picks() {
    return this.db.collection<FallbackPick>(premiereCollections.picks);
  }

  listDays(from: IstDay, to: IstDay, includeCancelled: boolean, session: ClientSession) {
    const filter: Filter<PremiereDay> = { istDay: { $gte: from, $lte: to } };
    if (!includeCancelled) filter.status = 'scheduled';
    return this.days.find(filter, { session }).sort({ istDay: 1, _id: 1 }).toArray();
  }

  scheduled(istDays: IstDay[], session: ClientSession) {
    return this.days
      .find({ istDay: { $in: istDays }, status: 'scheduled' }, { session })
      .sort({ istDay: 1 })
      .toArray();
  }

  cancelled(istDay: IstDay, session: ClientSession) {
    return this.days.findOne(
      { istDay, status: 'cancelled' },
      { session, sort: { cancelledAt: -1, _id: -1 } },
    );
  }

  async upcomingDaysForMedia(mediaId: ObjectId, today: IstDay, session: ClientSession) {
    const days = await this.days
      .find({ mediaId, status: 'scheduled', istDay: { $gte: today } }, { session, projection: { istDay: 1 } })
      .sort({ istDay: 1 })
      .toArray();
    return days.map(({ istDay }) => istDay);
  }

  async insertDay(day: PremiereDay, session: ClientSession) {
    const result = await this.days.insertOne(day, { session });
    requireWrite(result.acknowledged);
  }

  async updateDay(day: PremiereDay, session: ClientSession) {
    const { _id, ...changes } = day;
    const result = await this.days.updateOne({ _id, status: 'scheduled' }, { $set: changes }, { session });
    requireWrite(result.matchedCount === 1 && result.modifiedCount === 1);
  }

  async revision(istDay: IstDay, session: ClientSession) {
    return (await this.revisions.findOne({ _id: istDay }, { session }))?.revision ?? 0;
  }

  async incrementRevision(istDay: IstDay, updatedAt: Date, session: ClientSession) {
    const result = await this.revisions.updateOne(
      { _id: istDay },
      { $inc: { revision: 1 }, $set: { updatedAt } },
      { session, upsert: true },
    );
    requireWrite(result.upsertedCount === 1 || (result.matchedCount === 1 && result.modifiedCount === 1));
  }

  async fallbackIds(session: ClientSession) {
    return (await this.fallback.findOne({ _id: 'default' }, { session }))?.mediaIds ?? [];
  }

  async setFallback(mediaIds: ObjectId[], updatedAt: Date, updatedBy: ObjectId, session: ClientSession) {
    const result = await this.fallback.updateOne(
      { _id: 'default' },
      { $set: { mediaIds, updatedAt, updatedBy } },
      { session, upsert: true },
    );
    requireWrite(result.upsertedCount === 1 || (result.matchedCount === 1 && result.modifiedCount === 1));
  }

  pick(istDay: IstDay, session: ClientSession) {
    return this.picks.findOne({ istDay }, { session });
  }

  earlierPick(istDay: IstDay, session: ClientSession) {
    return this.picks.findOne({ istDay: { $lt: istDay } }, { session, sort: { istDay: -1 } });
  }

  async insertPick(pick: FallbackPick, session: ClientSession) {
    const result = await this.picks.insertOne(pick, { session });
    requireWrite(result.acknowledged);
  }
}
