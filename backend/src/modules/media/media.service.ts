import { Inject, Injectable, Optional } from '@nestjs/common';
import { MongoServerError, ObjectId, type ClientSession, type Filter } from 'mongodb';
import { z } from 'zod';
import { Clock } from '../../core/clock/clock';
import { parseObjectId } from '../../core/database/base-repository';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { AppError } from '../../core/errors/app-error';
import type { AuditAction } from '../audit/audit-actions';
import { AuditService, type AuditRecordInput } from '../audit/audit.service';
import { MediaRepository } from './media.repository';
import type { MediaInputDto, MediaOptionsQuery, MediaQuery } from './media.schemas';
import type {
  MediaAsset,
  MediaFields,
  MediaReferences,
  Taxonomy,
  TaxonomyDocument,
  TaxonomyInput,
  TaxonomyStatus,
} from './media.types';
import { OBJECT_STORAGE } from '../../platform/storage/storage.tokens';
import type { ObjectStorage } from '../../platform/storage/object-storage';

const cursorSchema = z.strictObject({ id: z.string().regex(/^[a-f0-9]{24}$/), createdAt: z.iso.datetime() });
const taxonomyErrors = {
  video_category: { duplicate: 'CATEGORY_NAME_TAKEN', missing: 'CATEGORY_NOT_FOUND' },
  difficulty: { duplicate: 'DIFFICULTY_NAME_TAKEN', missing: 'DIFFICULTY_NOT_FOUND' },
};
export const DEV_MEDIA_PRESETS = [
  { category: 'Hatha', difficulty: 'Beginner', key: '000000000000000000000a18' },
  { category: 'Vinyasa', difficulty: 'Intermediate', key: '000000000000000000000b18' },
  { category: 'Pranayama', difficulty: 'Advanced', key: '000000000000000000000c18' },
] as const;
type Actor = AuditRecordInput['actor'];

function notFound() {
  return new AppError('NOT_FOUND', 'Media record not found', 404);
}

function id(value: string, error = notFound()) {
  const parsed = parseObjectId(value);
  if (!parsed) throw error;
  return parsed;
}

function missingReference(kind: Taxonomy) {
  return new AppError(taxonomyErrors[kind].missing, 'An active category or difficulty is required', 422);
}

function changedFields<T extends object>(current: T, patch: Partial<T>) {
  return (Object.keys(patch) as Array<keyof T>).filter((key) => patch[key] !== current[key]).join(',');
}

function taxonomyResponse(doc: TaxonomyDocument) {
  return {
    id: doc._id.toHexString(),
    name: doc.name,
    order: doc.order,
    status: doc.status,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function reference(doc: TaxonomyDocument) {
  return { id: doc._id.toHexString(), name: doc.name };
}

function listItem(asset: Omit<MediaAsset, 'description'> & MediaReferences) {
  return {
    id: asset._id.toHexString(),
    title: asset.title,
    category: reference(asset.category),
    difficulty: reference(asset.difficulty),
    instructorName: asset.instructorName,
    processingStatus: asset.processingStatus,
    durationSeconds: asset.durationSeconds,
    createdAt: asset.createdAt.toISOString(),
    deletedAt: asset.deletedAt?.toISOString(),
    uploadFailureReason: asset.uploadFailureReason,
  };
}

@Injectable()
export class MediaService {
  constructor(
    private readonly repository: MediaRepository,
    private readonly transaction: TransactionRunner,
    private readonly clock: Clock,
    private readonly audit: AuditService,
    @Optional() @Inject(OBJECT_STORAGE) private readonly storage?: ObjectStorage,
  ) {}

  async listTaxonomy(kind: Taxonomy, query: Record<string, unknown>) {
    if (Object.keys(query).length) throw new AppError('VALIDATION_FAILED', 'Unexpected taxonomy query', 400);
    return (await this.repository.listTaxonomy(kind)).map(taxonomyResponse);
  }

  async createTaxonomy(kind: Taxonomy, input: TaxonomyInput, actor: Actor) {
    const doc = await this.withUniqueName(kind, (session) =>
      this.insertTaxonomy(kind, input, actor, session),
    );
    return taxonomyResponse(doc);
  }

  private async insertTaxonomy(kind: Taxonomy, input: TaxonomyInput, actor: Actor, session: ClientSession) {
    const now = this.clock.now();
    const doc: TaxonomyDocument = {
      ...input,
      _id: new ObjectId(),
      nameKey: input.name.toLowerCase(),
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };
    await this.repository.insertTaxonomy(kind, doc, session);
    await this.record(
      `${kind}.create`,
      kind,
      doc._id,
      actor,
      { changedFields: 'name,order,status' },
      session,
    );
    return doc;
  }

  async updateTaxonomy(kind: Taxonomy, value: string, patch: Partial<TaxonomyInput>, actor: Actor) {
    const key = id(value);
    return this.withUniqueName(kind, async (session) => {
      const doc = await this.repository.findTaxonomy(kind, key, session);
      if (!doc) throw notFound();
      const changed = changedFields(doc, patch);
      if (!changed) return taxonomyResponse(doc);
      const updated = { ...doc, ...patch, updatedAt: this.clock.now() };
      const matched = await this.repository.updateTaxonomy(
        kind,
        key,
        { ...patch, nameKey: updated.name.toLowerCase(), updatedAt: updated.updatedAt },
        session,
      );
      if (!matched) throw notFound();
      await this.record(`${kind}.update`, kind, key, actor, { changedFields: changed }, session);
      return taxonomyResponse(updated);
    });
  }

  async setTaxonomyStatus(kind: Taxonomy, value: string, status: TaxonomyStatus, actor: Actor) {
    const key = id(value);
    return this.transaction.run(async (session) => {
      const doc = await this.repository.findTaxonomy(kind, key, session);
      if (!doc) throw notFound();
      if (doc.status === status) return taxonomyResponse(doc);
      const changes = { status, updatedAt: this.clock.now() };
      if (!(await this.repository.updateTaxonomy(kind, key, changes, session))) throw notFound();
      await this.record(
        status === 'active' ? `${kind}.reactivate` : `${kind}.deactivate`,
        kind,
        key,
        actor,
        { changedFields: 'status' },
        session,
      );
      return taxonomyResponse({ ...doc, ...changes });
    });
  }

  async list(query: MediaQuery) {
    const filter: Filter<MediaAsset> = {};
    if (!query.includeDeleted) filter.deletedAt = { $exists: false };
    if (query.categoryId !== undefined) filter.categoryId = id(query.categoryId);
    if (query.difficultyId !== undefined) filter.difficultyId = id(query.difficultyId);
    if (query.processingStatus) filter.processingStatus = query.processingStatus;
    if (query.q) filter.$text = { $search: query.q };
    if (query.cursor) {
      const decoded = Buffer.from(query.cursor, 'base64url');
      const parsed = this.parseCursor(decoded, query.cursor);
      const createdAt = new Date(parsed.createdAt);
      filter.$or = [{ createdAt: { $lt: createdAt } }, { createdAt, _id: { $lt: id(parsed.id) } }];
    }
    const rows = await this.repository.listMedia(filter, query.limit + 1);
    const items = await Promise.all(
      rows.slice(0, query.limit).map(async (row) => this.withThumbnail(listItem(row), row.thumbnailKey)),
    );
    const last = items.at(-1);
    return {
      items,
      ...(rows.length > query.limit && last
        ? {
            nextCursor: Buffer.from(JSON.stringify({ id: last.id, createdAt: last.createdAt })).toString(
              'base64url',
            ),
          }
        : {}),
    };
  }

  async mediaOptions(query: MediaOptionsQuery) {
    const result = await this.list({ ...query, processingStatus: 'ready', includeDeleted: false });
    return {
      items: result.items.map(({ id, title, category, difficulty, instructorName, durationSeconds }) => ({
        id,
        title,
        category,
        difficulty,
        instructorName,
        durationSeconds,
      })),
      ...(result.nextCursor ? { nextCursor: result.nextCursor } : {}),
    };
  }

  private async withThumbnail<T extends Record<string, unknown>>(value: T, thumbnailKey?: string) {
    if (!thumbnailKey || !this.storage) return value;
    return { ...value, thumbnailUrl: (await this.storage.signGetObject(thumbnailKey, 10 * 60)).url };
  }

  private parseCursor(decoded: Buffer, cursor: string) {
    try {
      if (decoded.toString('base64url') !== cursor) throw new Error('Invalid cursor encoding');
      return cursorSchema.parse(JSON.parse(decoded.toString('utf8')));
    } catch {
      throw new AppError('VALIDATION_FAILED', 'Invalid media cursor', 400);
    }
  }

  detail(value: string, session?: ClientSession) {
    return this.readDetail(id(value), session);
  }

  private async readDetail(key: ObjectId, session?: ClientSession) {
    const asset = await this.repository.detail(key, session);
    if (!asset) throw notFound();
    return this.withThumbnail(
      {
        ...listItem(asset),
        description: asset.description,
        updatedAt: asset.updatedAt.toISOString(),
        createdBy: asset.createdBy.toHexString(),
        archivedAt: asset.archivedAt?.toISOString(),
      },
      session ? undefined : asset.thumbnailKey,
    );
  }

  create(input: MediaInputDto, actor: Actor, staffId: ObjectId) {
    return this.transaction.run(async (session) => {
      const fields = {
        ...input,
        categoryId: id(input.categoryId, missingReference('video_category')),
        difficultyId: id(input.difficultyId, missingReference('difficulty')),
      };
      const asset = await this.insertAsset(fields, actor, staffId, session);
      return this.readDetail(asset._id, session);
    });
  }

  // TODO(Task 19): thumbnail upload via object storage (FR-094)
  private async insertAsset(
    fields: MediaFields,
    actor: Actor,
    staffId: ObjectId,
    session: ClientSession,
    key = new ObjectId(),
  ) {
    await this.lockReferences(fields, session);
    const now = this.clock.now();
    const asset: MediaAsset = {
      ...fields,
      _id: key,
      processingStatus: 'awaiting_upload',
      createdAt: now,
      updatedAt: now,
      createdBy: staffId,
    };
    await this.repository.insertAsset(asset, session);
    await this.record(
      'media.create',
      'media',
      asset._id,
      actor,
      {
        categoryId: fields.categoryId.toHexString(),
        difficultyId: fields.difficultyId.toHexString(),
        changedFields: 'title,description,categoryId,difficultyId,instructorName,processingStatus',
      },
      session,
    );
    return asset;
  }

  update(value: string, input: Partial<MediaInputDto>, actor: Actor) {
    const key = id(value);
    return this.transaction.run(async (session) => {
      const asset = await this.repository.findAsset(key, session);
      if (!asset) throw notFound();
      if (asset.deletedAt !== undefined)
        throw new AppError('MEDIA_DELETED', 'Deleted media cannot be edited', 409);
      const current = {
        title: asset.title,
        description: asset.description,
        instructorName: asset.instructorName,
        categoryId: asset.categoryId.toHexString(),
        difficultyId: asset.difficultyId.toHexString(),
      };
      const { categoryId, difficultyId, ...text } = input;
      const fields = {
        ...current,
        ...text,
        categoryId:
          categoryId === undefined ? asset.categoryId : id(categoryId, missingReference('video_category')),
        difficultyId:
          difficultyId === undefined ? asset.difficultyId : id(difficultyId, missingReference('difficulty')),
      };
      const changed = changedFields(current, {
        ...text,
        categoryId: fields.categoryId.toHexString(),
        difficultyId: fields.difficultyId.toHexString(),
      });
      if (!changed) return this.readDetail(key, session);
      await this.lockReferences(fields, session);
      if (!(await this.repository.updateAsset(key, { ...fields, updatedAt: this.clock.now() }, session)))
        throw notFound();
      await this.record(
        'media.update',
        'media',
        key,
        actor,
        {
          categoryId: fields.categoryId.toHexString(),
          difficultyId: fields.difficultyId.toHexString(),
          changedFields: changed,
        },
        session,
      );
      return this.readDetail(key, session);
    });
  }

  seedDevMedia() {
    return this.transaction.run(async (session) => {
      const owner = await this.repository.findBootstrappedOwner(session);
      if (!owner)
        throw new AppError('DEV_MEDIA_OWNER_REQUIRED', 'Bootstrap the staff owner before seeding media', 409);
      const actor = { type: 'cli' } as const;
      const counts = { categories: 0, difficulties: 0, assets: 0 };

      for (const [order, preset] of DEV_MEDIA_PRESETS.entries()) {
        let category = await this.repository.findTaxonomyByName(
          'video_category',
          preset.category.toLowerCase(),
          session,
        );
        if (!category) {
          category = await this.insertTaxonomy(
            'video_category',
            { name: preset.category, order },
            actor,
            session,
          );
          counts.categories++;
        }
        let difficulty = await this.repository.findTaxonomyByName(
          'difficulty',
          preset.difficulty.toLowerCase(),
          session,
        );
        if (!difficulty) {
          difficulty = await this.insertTaxonomy(
            'difficulty',
            { name: preset.difficulty, order },
            actor,
            session,
          );
          counts.difficulties++;
        }
        const key = new ObjectId(preset.key);
        if (await this.repository.findAsset(key, session)) continue;
        await this.insertAsset(
          {
            title: `DEV PLACEHOLDER - ${preset.category}`,
            description: 'DEV PLACEHOLDER',
            instructorName: 'DEV PLACEHOLDER',
            categoryId: category._id,
            difficultyId: difficulty._id,
          },
          actor,
          owner._id,
          session,
          key,
        );
        counts.assets++;
      }
      return counts;
    });
  }

  private async lockReferences(fields: MediaFields, session: ClientSession) {
    if (!(await this.repository.lockActiveTaxonomy('video_category', fields.categoryId, session)))
      throw missingReference('video_category');
    if (!(await this.repository.lockActiveTaxonomy('difficulty', fields.difficultyId, session)))
      throw missingReference('difficulty');
  }

  private async withUniqueName<T>(kind: Taxonomy, write: (session: ClientSession) => Promise<T>) {
    try {
      return await this.transaction.run(write);
    } catch (error) {
      if (
        error instanceof MongoServerError &&
        error.code === 11000 &&
        (error.keyPattern as { nameKey?: number } | undefined)?.nameKey
      )
        throw new AppError(taxonomyErrors[kind].duplicate, 'The name is already in use', 409);
      throw error;
    }
  }

  private record(
    action: AuditAction,
    target: Taxonomy | 'media',
    key: ObjectId,
    actor: Actor,
    metadata: AuditRecordInput['metadata'],
    session: ClientSession,
  ) {
    return this.audit.record(
      { action, target: { type: target, id: key.toHexString() }, actor, metadata },
      session,
    );
  }
}
