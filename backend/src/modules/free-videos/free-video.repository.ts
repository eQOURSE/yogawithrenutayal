import { Inject, Injectable } from '@nestjs/common';
import { Db, type ClientSession, type Filter, type ObjectId } from 'mongodb';
import { BaseRepository } from '../../core/database/base-repository';
import { MONGO_DB } from '../../core/database/mongo.tokens';
import { taxonomyCollections, type TaxonomyDocument } from '../media/media.types';
import type { FreeVideo, FreeVideoFields } from './free-video.types';

export const FREE_VIDEOS_COLLECTION = 'free_videos';
type ListItem = Omit<FreeVideo, 'description'>;
type Category = Pick<TaxonomyDocument, '_id' | 'name'>;

@Injectable()
export class FreeVideoRepository extends BaseRepository<FreeVideo> {
  private readonly categories;

  constructor(@Inject(MONGO_DB) db: Db) {
    super(db, FREE_VIDEOS_COLLECTION);
    this.categories = db.collection<TaxonomyDocument>(taxonomyCollections.video_category);
  }

  insert(video: FreeVideo, session: ClientSession) {
    return this.collection.insertOne(video, { session });
  }

  find(filter: Filter<FreeVideo>, session?: ClientSession) {
    return this.collection.findOne(filter, this.opts(session));
  }

  update(
    _id: ObjectId,
    changes: Partial<FreeVideoFields & Pick<FreeVideo, 'status' | 'publishedAt' | 'updatedAt' | 'updatedBy'>>,
    session: ClientSession,
  ) {
    return this.collection.updateOne({ _id }, { $set: changes }, { session });
  }

  delete(_id: ObjectId, session: ClientSession) {
    return this.collection.deleteOne({ _id }, { session });
  }

  list(filter: Filter<FreeVideo>, limit: number) {
    return this.collection
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit)
      .project<ListItem>({ description: 0 })
      .toArray();
  }

  categoryReferences(ids: ObjectId[]) {
    return this.categories
      .find({ _id: { $in: ids } })
      .project<Category>({ name: 1 })
      .toArray();
  }

  async studentCategories() {
    const ids = await this.collection.distinct('categoryId', { status: 'published' });
    return this.categories
      .find({ _id: { $in: ids }, status: 'active' })
      .sort({ order: 1, name: 1 })
      .project<Category>({ name: 1 })
      .toArray();
  }
}
