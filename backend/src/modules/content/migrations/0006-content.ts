import type { Db } from 'mongodb';
import type { Migration } from '../../../core/database/migrations/migration-runner';

async function ensureCollection(db: Db, name: string) {
  try {
    await db.createCollection(name);
  } catch (error: unknown) {
    if ((error as { code?: number }).code !== 48) throw error;
  }
}

export const contentMigration: Migration = {
  version: '0006',
  name: 'content',
  async up(db) {
    await ensureCollection(db, 'faq_categories');
    await ensureCollection(db, 'faqs');
    await ensureCollection(db, 'policy_documents');
    await db
      .collection('faq_categories')
      .createIndex({ nameKey: 1 }, { unique: true, name: 'faq_category_name_key' });
    await db
      .collection('faqs')
      .createIndex({ categoryId: 1, status: 1, order: 1 }, { name: 'faq_category_status_order' });
    await db
      .collection('policy_documents')
      .createIndex({ type: 1, version: 1 }, { unique: true, name: 'policy_type_version' });
    await db
      .collection('policy_documents')
      .createIndex(
        { type: 1 },
        { unique: true, name: 'policy_current_type', partialFilterExpression: { status: 'published' } },
      );
    await db
      .collection('policy_documents')
      .createIndex(
        { type: 1 },
        { unique: true, name: 'policy_draft_type', partialFilterExpression: { status: 'draft' } },
      );
  },
  async down(db) {
    for (const name of ['faq_categories', 'faqs', 'policy_documents']) {
      try {
        await db.dropCollection(name);
      } catch (error: unknown) {
        if ((error as { code?: number }).code !== 26) throw error;
      }
    }
  },
};
