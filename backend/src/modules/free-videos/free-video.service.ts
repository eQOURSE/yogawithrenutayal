import { Injectable } from '@nestjs/common';
import { MongoServerError, ObjectId, type ClientSession, type Filter } from 'mongodb';
import { z } from 'zod';
import { Clock } from '../../core/clock/clock';
import { parseObjectId } from '../../core/database/base-repository';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { AppError } from '../../core/errors/app-error';
import type { AuditAction } from '../audit/audit-actions';
import { AuditService } from '../audit/audit.service';
import { MediaRepository } from '../media/media.repository';
import { DEV_MEDIA_PRESETS } from '../media/media.service';
import { parseYouTubeVideoId } from './free-video-link';
import { FreeVideoRepository } from './free-video.repository';
import type {
  AdminFreeVideoQueryDto,
  CreateFreeVideoDto,
  EditFreeVideoDto,
  StudentFreeVideoQueryDto,
} from './free-video.schemas';
import type { FreeVideo, FreeVideoActor, FreeVideoFields } from './free-video.types';

const cursorSchema = z.strictObject({ id: z.string().regex(/^[a-f0-9]{24}$/), createdAt: z.iso.datetime() });
type VideoSummary = Omit<FreeVideo, 'description'>;
type VideoQuery = StudentFreeVideoQueryDto & { status?: FreeVideo['status'] };

function notFound() {
  return new AppError('NOT_FOUND', 'Free video not found', 404);
}

function inactiveCategory() {
  return new AppError('CATEGORY_NOT_FOUND', 'An active category is required', 422);
}

function objectId(value: string, error = notFound) {
  const id = parseObjectId(value);
  if (!id) throw error();
  return id;
}

function byCursor(cursor: string): Filter<FreeVideo> {
  try {
    const bytes = Buffer.from(cursor, 'base64url');
    if (bytes.toString('base64url') !== cursor) throw new Error('Invalid encoding');
    const decoded = cursorSchema.parse(JSON.parse(bytes.toString('utf8')));
    const createdAt = new Date(decoded.createdAt);
    return {
      $or: [{ createdAt: { $lt: createdAt } }, { createdAt, _id: { $lt: new ObjectId(decoded.id) } }],
    };
  } catch {
    throw new AppError('VALIDATION_FAILED', 'Invalid free video cursor', 400);
  }
}

function baseItem(doc: VideoSummary) {
  const { youtubeVideoId, title, durationSeconds } = doc;
  return { id: doc._id.toHexString(), youtubeVideoId, title, durationSeconds };
}

function adminItem(doc: VideoSummary) {
  return {
    ...baseItem(doc),
    categoryId: doc.categoryId.toHexString(),
    status: doc.status,
    publishedAt: doc.publishedAt?.toISOString(),
    createdAt: doc.createdAt.toISOString(),
    createdBy: doc.createdBy.toHexString(),
    updatedAt: doc.updatedAt.toISOString(),
    updatedBy: doc.updatedBy.toHexString(),
  };
}

function adminDetail(doc: FreeVideo) {
  return { ...adminItem(doc), description: doc.description };
}

function categoryItem(doc: { _id: ObjectId; name: string }) {
  return { id: doc._id.toHexString(), name: doc.name };
}

@Injectable()
export class FreeVideoService {
  constructor(
    private readonly repository: FreeVideoRepository,
    private readonly media: MediaRepository,
    private readonly transactions: TransactionRunner,
    private readonly clock: Clock,
    private readonly audit: AuditService,
  ) {}

  async adminList(query: AdminFreeVideoQueryDto) {
    const { documents, nextCursor } = await this.list(query);
    return { items: documents.map(adminItem), nextCursor };
  }

  async adminDetail(id: string) {
    return adminDetail(await this.find({ _id: objectId(id) }));
  }

  async studentList(query: StudentFreeVideoQueryDto) {
    const { documents, nextCursor } = await this.list({ ...query, status: 'published' });
    const categories = await this.repository.categoryReferences(documents.map((doc) => doc.categoryId));
    const byId = new Map(categories.map((doc) => [doc._id.toHexString(), categoryItem(doc)]));
    return {
      items: documents.map((doc) => ({
        ...baseItem(doc),
        category: byId.get(doc.categoryId.toHexString())!,
      })),
      nextCursor,
    };
  }

  async studentDetail(id: string) {
    const doc = await this.find({ _id: objectId(id), status: 'published' });
    const [category] = await this.repository.categoryReferences([doc.categoryId]);
    if (!category) throw notFound();
    return { ...baseItem(doc), category: categoryItem(category), description: doc.description };
  }

  async studentCategories() {
    return (await this.repository.studentCategories()).map(categoryItem);
  }

  async adminCategories() {
    return (await this.media.listActiveTaxonomy('video_category')).map(categoryItem);
  }

  async create(input: CreateFreeVideoDto, actor: FreeVideoActor) {
    const { youtubeUrl, categoryId, ...fields } = input;
    const youtubeVideoId = parseYouTubeVideoId(youtubeUrl);
    try {
      const doc = await this.transactions.run((session) =>
        this.insert(
          youtubeVideoId,
          { ...fields, categoryId: objectId(categoryId, inactiveCategory) },
          actor,
          session,
        ),
      );
      return adminDetail(doc);
    } catch (error) {
      if (
        error instanceof MongoServerError &&
        error.code === 11000 &&
        (error.keyPattern as Record<string, unknown> | undefined)?.youtubeVideoId === 1
      ) {
        throw new AppError('FREE_VIDEO_DUPLICATE', 'This YouTube video is already in the catalogue', 409);
      }
      throw error;
    }
  }

  edit(id: string, patch: EditFreeVideoDto, actor: FreeVideoActor) {
    const _id = objectId(id);
    return this.transactions.run(async (session) => {
      const current = await this.find({ _id }, session);
      const { categoryId, ...text } = patch;
      const category = categoryId === undefined ? current.categoryId : objectId(categoryId, inactiveCategory);
      const fields: Partial<FreeVideoFields> = text;
      if (!category.equals(current.categoryId)) fields.categoryId = category;
      const changedFields = (Object.keys(fields) as (keyof FreeVideoFields)[]).filter(
        (key) => fields[key] !== current[key],
      );
      if (!changedFields.length) return adminDetail(current);
      await this.lockCategory(category, session);
      return this.write(
        current,
        fields,
        'free_video.update',
        actor,
        { changedFields: changedFields.join(',') },
        session,
      );
    });
  }

  setStatus(id: string, status: FreeVideo['status'], actor: FreeVideoActor) {
    const _id = objectId(id);
    return this.transactions.run(async (session) => {
      const current = await this.find({ _id }, session);
      if (current.status === status) return adminDetail(current);
      if (status === 'published') {
        return this.publish(current, actor, session);
      }
      return this.write(current, { status }, 'free_video.unpublish', actor, {}, session);
    });
  }

  delete(id: string, actor: FreeVideoActor) {
    const _id = objectId(id);
    return this.transactions.run(async (session) => {
      const current = await this.find({ _id }, session);
      const result = await this.repository.delete(_id, session);
      if (result.deletedCount !== 1) throw notFound();
      await this.record(
        'free_video.delete',
        current,
        actor,
        { youtubeVideoId: current.youtubeVideoId },
        session,
      );
    });
  }

  seedDevFreeVideos() {
    return this.transactions.run(async (session) => {
      const owner = await this.media.findBootstrappedOwner(session);
      if (!owner)
        throw new AppError(
          'DEV_MEDIA_OWNER_REQUIRED',
          'Bootstrap the staff owner before seeding free videos',
          409,
        );
      const actor: FreeVideoActor = { staffId: owner._id, audit: { type: 'cli' } };
      const counts = { created: 0, published: 0 };
      for (const [index, preset] of DEV_MEDIA_PRESETS.entries()) {
        const category = await this.media.findTaxonomyByName(
          'video_category',
          preset.category.toLowerCase(),
          session,
        );
        if (category?.status !== 'active') {
          throw new AppError(
            'DEV_FREE_VIDEO_CATEGORIES_REQUIRED',
            'Run dev:seed-media first. All three seeded video categories must be active.',
            409,
          );
        }
        const youtubeVideoId = `devPlace00${index + 1}`;
        if (await this.repository.find({ youtubeVideoId }, session)) continue;
        const video = await this.insert(
          youtubeVideoId,
          {
            categoryId: category._id,
            title: `DEV PLACEHOLDER - ${preset.category}`,
            description: 'DEV PLACEHOLDER',
          },
          actor,
          session,
        );
        counts.created++;
        await this.publish(video, actor, session);
        counts.published++;
      }
      return counts;
    });
  }

  private async insert(
    youtubeVideoId: string,
    fields: FreeVideoFields,
    actor: FreeVideoActor,
    session: ClientSession,
  ) {
    await this.lockCategory(fields.categoryId, session);
    const now = this.clock.now();
    const video: FreeVideo = {
      ...fields,
      _id: new ObjectId(),
      youtubeVideoId,
      status: 'unpublished',
      createdAt: now,
      updatedAt: now,
      createdBy: actor.staffId,
      updatedBy: actor.staffId,
    };
    const inserted = await this.repository.insert(video, session);
    if (!inserted.acknowledged || !inserted.insertedId.equals(video._id))
      throw new Error('Free video insert was not acknowledged');
    await this.record('free_video.create', video, actor, { youtubeVideoId }, session);
    return video;
  }

  private publish(video: FreeVideo, actor: FreeVideoActor, session: ClientSession) {
    return this.write(
      video,
      { status: 'published', publishedAt: this.clock.now() },
      'free_video.publish',
      actor,
      {},
      session,
    );
  }

  private async list({ cursor, limit, q, categoryId, status }: VideoQuery) {
    const filter: Filter<FreeVideo> = cursor === undefined ? {} : byCursor(cursor);
    if (q !== undefined) filter.$text = { $search: q };
    if (categoryId !== undefined) filter.categoryId = objectId(categoryId);
    if (status !== undefined) filter.status = status;
    const documents = await this.repository.list(filter, limit + 1);
    let nextCursor: string | undefined;
    if (documents.length > limit) {
      documents.pop();
      const last = documents[documents.length - 1]!;
      nextCursor = Buffer.from(
        JSON.stringify({ id: last._id.toHexString(), createdAt: last.createdAt.toISOString() }),
      ).toString('base64url');
    }
    return { documents, nextCursor };
  }

  private async find(filter: Filter<FreeVideo>, session?: ClientSession) {
    const video = await this.repository.find(filter, session);
    if (!video) throw notFound();
    return video;
  }

  private async lockCategory(categoryId: ObjectId, session: ClientSession) {
    if (!(await this.media.lockActiveTaxonomy('video_category', categoryId, session)))
      throw inactiveCategory();
  }

  private async write(
    current: FreeVideo,
    fields: Partial<FreeVideo>,
    action: AuditAction,
    actor: FreeVideoActor,
    metadata: Record<string, string>,
    session: ClientSession,
  ) {
    const changes = { ...fields, updatedAt: this.clock.now(), updatedBy: actor.staffId };
    const result = await this.repository.update(current._id, changes, session);
    if (result.matchedCount !== 1 || result.modifiedCount !== 1)
      throw new Error('Free video update did not complete');
    const updated = { ...current, ...changes };
    await this.record(action, updated, actor, metadata, session);
    return adminDetail(updated);
  }

  private record(
    action: AuditAction,
    doc: FreeVideo,
    { audit: actor }: FreeVideoActor,
    metadata: Record<string, string>,
    session: ClientSession,
  ) {
    const id = doc._id.toHexString();
    return this.audit.record(
      {
        action,
        actor,
        target: { type: 'free_video', id },
        metadata: { freeVideoId: id, categoryId: doc.categoryId.toHexString(), ...metadata },
      },
      session,
    );
  }
}
