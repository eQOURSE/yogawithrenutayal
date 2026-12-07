import { ClientSession, Collection, Db, Document, ObjectId } from 'mongodb';

/**
 * Base for hand-written repositories. Each repository owns one collection; its
 * indexes are declared in a migration. Every write method accepts an optional
 * session so callers can compose repositories inside TransactionRunner.run().
 * Repositories build queries from typed values only, never from raw client input,
 * which keeps operator injection out of filters.
 */
export abstract class BaseRepository<TSchema extends Document> {
  protected readonly collection: Collection<TSchema>;

  protected constructor(db: Db, collectionName: string) {
    this.collection = db.collection<TSchema>(collectionName);
  }

  protected opts(session?: ClientSession): { session?: ClientSession } {
    return session ? { session } : {};
  }
}

const OBJECT_ID_HEX = /^[0-9a-fA-F]{24}$/;

/** Strict 24-hex ObjectId parsing for ids received over the API. */
export function parseObjectId(value: string): ObjectId | null {
  return OBJECT_ID_HEX.test(value) ? new ObjectId(value) : null;
}
