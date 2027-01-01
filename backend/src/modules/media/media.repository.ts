import { Inject, Injectable } from '@nestjs/common';
import { Db, ObjectId, type ClientSession, type Document, type Filter } from 'mongodb';
import type { StaffAccount } from '../staff/staff.types';
import { MONGO_DB } from '../../core/database/mongo.tokens';
import {
  taxonomyCollections,
  type MediaAsset,
  type MediaReferences,
  type Taxonomy,
  type TaxonomyDocument,
  type MediaUpload,
} from './media.types';

const references: Document[] = [
  {
    $lookup: {
      from: taxonomyCollections.video_category,
      localField: 'categoryId',
      foreignField: '_id',
      as: 'category',
    },
  },
  { $unwind: '$category' },
  {
    $lookup: {
      from: taxonomyCollections.difficulty,
      localField: 'difficultyId',
      foreignField: '_id',
      as: 'difficulty',
    },
  },
  { $unwind: '$difficulty' },
];

@Injectable()
export class MediaRepository {
  constructor(@Inject(MONGO_DB) private readonly db: Db) {}

  private get assets() {
    return this.db.collection<MediaAsset>('media_assets');
  }
  private get uploads() {
    return this.db.collection<MediaUpload>('media_uploads');
  }

  private taxonomy(kind: Taxonomy) {
    return this.db.collection<TaxonomyDocument>(taxonomyCollections[kind]);
  }

  listTaxonomy(kind: Taxonomy) {
    return this.taxonomy(kind).find().sort({ order: 1, nameKey: 1 }).toArray();
  }

  listActiveTaxonomy(kind: Taxonomy) {
    return this.taxonomy(kind).find({ status: 'active' }).sort({ order: 1, name: 1 }).toArray();
  }

  findTaxonomy(kind: Taxonomy, _id: ObjectId, session: ClientSession) {
    return this.taxonomy(kind).findOne({ _id }, { session });
  }

  findTaxonomyByName(kind: Taxonomy, nameKey: string, session: ClientSession) {
    return this.taxonomy(kind).findOne({ nameKey }, { session });
  }

  findBootstrappedOwner(session: ClientSession) {
    return this.db
      .collection<StaffAccount>('staff_accounts')
      .findOne<Pick<StaffAccount, '_id'>>(
        { isOwner: true, isSuperAdmin: true },
        { session, projection: { _id: 1 } },
      );
  }

  insertTaxonomy(kind: Taxonomy, doc: TaxonomyDocument, session: ClientSession) {
    return this.taxonomy(kind).insertOne(doc, { session });
  }

  async updateTaxonomy(
    kind: Taxonomy,
    _id: ObjectId,
    changes: Partial<TaxonomyDocument>,
    session: ClientSession,
  ) {
    const result = await this.taxonomy(kind).updateOne({ _id }, { $set: changes }, { session });
    return result.matchedCount === 1;
  }

  async lockActiveTaxonomy(kind: Taxonomy, _id: ObjectId, session: ClientSession) {
    const collection = this.taxonomy(kind);
    // An actual write makes a concurrent state change conflict with this transaction.
    // Removing the marker in the same transaction keeps it out of persisted metadata.
    const lock = await collection.updateOne(
      { _id, status: 'active' },
      { $set: { mediaWriteLock: true } },
      { session },
    );
    if (lock.matchedCount !== 1) return false;
    if (lock.modifiedCount !== 1) throw new Error('Active taxonomy lock was not written');
    const cleared = await collection.updateOne({ _id }, { $unset: { mediaWriteLock: '' } }, { session });
    return cleared.matchedCount === 1 && cleared.modifiedCount === 1;
  }

  listMedia(filter: Filter<MediaAsset>, limit: number) {
    return this.assets
      .aggregate<Omit<MediaAsset, 'description'> & MediaReferences>([
        { $match: filter },
        { $sort: { createdAt: -1, _id: -1 } },
        { $limit: limit },
        { $project: { description: 0 } },
        ...references,
      ])
      .toArray();
  }

  detail(_id: ObjectId, session?: ClientSession) {
    return this.assets
      .aggregate<MediaAsset & MediaReferences>([{ $match: { _id } }, ...references], { session })
      .next();
  }

  findAsset(_id: ObjectId, session: ClientSession) {
    return this.assets.findOne({ _id }, { session });
  }

  findAssets(ids: ObjectId[], session: ClientSession) {
    return this.assets.find({ _id: { $in: ids } }, { session }).toArray();
  }

  async markDeleted(_id: ObjectId, deletedAt: Date, deletedBy: ObjectId, session: ClientSession) {
    const result = await this.assets.updateOne(
      { _id, deletedAt: { $exists: false } },
      { $set: { deletedAt, deletedBy } },
      { session },
    );
    if (result.matchedCount !== 1 || result.modifiedCount !== 1)
      throw new Error('Media deletion did not complete');
  }

  async lockPlayable(_id: ObjectId, session: ClientSession) {
    // The actual write conflicts with any concurrent deletion of this asset.
    const lock = await this.assets.updateOne(
      { _id, processingStatus: 'ready', deletedAt: { $exists: false } },
      { $set: { premiereWriteLock: true } },
      { session },
    );
    if (lock.matchedCount !== 1) return null;
    if (lock.modifiedCount !== 1) throw new Error('Media write lock was not acquired');
    const cleared = await this.assets.updateOne({ _id }, { $unset: { premiereWriteLock: '' } }, { session });
    if (cleared.matchedCount !== 1 || cleared.modifiedCount !== 1)
      throw new Error('Media write lock was not cleared');
    return this.findAsset(_id, session);
  }

  insertAsset(doc: MediaAsset, session: ClientSession) {
    return this.assets.insertOne(doc, { session });
  }

  async updateAsset(_id: ObjectId, changes: Partial<MediaAsset>, session: ClientSession) {
    const result = await this.assets.updateOne({ _id }, { $set: changes }, { session });
    return result.matchedCount === 1;
  }
  async updateAssetExpected(
    _id: ObjectId,
    expected: Partial<MediaAsset>,
    changes: Partial<MediaAsset>,
    session: ClientSession,
    unset: string[] = [],
  ) {
    const update: { $set?: Partial<MediaAsset>; $unset?: Record<string, ''> } = { $set: changes };
    if (unset.length) update.$unset = Object.fromEntries(unset.map((key) => [key, '']));
    const result = await this.assets.updateOne({ _id, ...expected }, update, { session });
    return result.matchedCount === 1;
  }

  findActiveUpload(mediaId: ObjectId, session: ClientSession) {
    return this.uploads.findOne({ mediaId, kind: 'source', status: 'active' }, { session });
  }
  findUpload(_id: ObjectId, session?: ClientSession) {
    return this.uploads.findOne({ _id }, { session });
  }
  listUploadPartsUpload(_id: ObjectId, session?: ClientSession) {
    return this.uploads.findOne({ _id }, { session });
  }
  insertUpload(doc: MediaUpload, session: ClientSession) {
    return this.uploads.insertOne(doc, { session });
  }
  async updateUpload(
    _id: ObjectId,
    filter: Filter<MediaUpload>,
    changes: Partial<MediaUpload>,
    session: ClientSession,
  ) {
    const result = await this.uploads.updateOne({ _id, ...filter }, { $set: changes }, { session });
    if (result.matchedCount !== 1) throw new Error('Media upload state changed');
  }
  activeUploadsDue(now: Date) {
    return this.uploads.find({ status: 'active', expiresAt: { $lte: now } }).toArray();
  }
}
