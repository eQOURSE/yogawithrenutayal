import type { Migration } from '../../../core/database/migrations/migration-runner';
export const mediaUploadsMigration: Migration = {
  version: '0013',
  name: 'media-uploads',
  async up(db) {
    await db
      .collection('media_uploads')
      .createIndex({ mediaId: 1 }, { partialFilterExpression: { status: 'active' }, unique: true });
    await db.collection('media_uploads').createIndex({ status: 1, expiresAt: 1 });
  },
  async down(db) {
    await db.dropCollection('media_uploads');
  },
};
