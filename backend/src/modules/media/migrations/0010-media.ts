import type { Migration } from '../../../core/database/migrations/migration-runner';
import { taxonomyCollections } from '../media.types';

export const mediaMigration: Migration = {
  version: '0010',
  name: 'media',
  async up(db) {
    for (const collection of Object.values(taxonomyCollections)) {
      await db.collection(collection).createIndex({ nameKey: 1 }, { unique: true });
    }
    await db
      .collection('media_assets')
      .createIndexes([
        { key: { processingStatus: 1, createdAt: -1 } },
        { key: { categoryId: 1 } },
        { key: { difficultyId: 1 } },
        { key: { title: 'text' } },
      ]);
  },
  async down(db) {
    for (const collection of ['media_assets', ...Object.values(taxonomyCollections)]) {
      await db.dropCollection(collection);
    }
  },
};
