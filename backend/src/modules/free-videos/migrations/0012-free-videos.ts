import type { Migration } from '../../../core/database/migrations/migration-runner';
import { FREE_VIDEOS_COLLECTION } from '../free-video.repository';

export const freeVideosMigration: Migration = {
  version: '0012',
  name: 'free-videos',
  async up(db) {
    await db
      .collection(FREE_VIDEOS_COLLECTION)
      .createIndexes([
        { key: { youtubeVideoId: 1 }, unique: true },
        { key: { status: 1, createdAt: -1, _id: -1 } },
        { key: { categoryId: 1, status: 1, createdAt: -1 } },
        { key: { title: 'text', description: 'text' }, weights: { title: 10, description: 1 } },
      ]);
  },
  async down(db) {
    await db.dropCollection(FREE_VIDEOS_COLLECTION);
  },
};
