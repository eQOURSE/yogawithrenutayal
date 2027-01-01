import { randomUUID } from 'node:crypto';
import { Db, MongoClient } from 'mongodb';
import { RUNTIME_ADAPTERS } from '../../src/core/database/mongo-client';

/** URI of the shared in-memory replica set started by mongo-global-setup.js. */
export function mongoTestUri(): string {
  const uri = process.env.MONGO_TEST_URI;
  if (!uri) throw new Error('MONGO_TEST_URI is not set; is the Jest globalSetup configured?');
  return uri;
}

/** A unique database name so test files never share state. */
export function uniqueDbName(prefix = 'test'): string {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

export interface TestDatabase {
  client: MongoClient;
  db: Db;
  dbName: string;
  drop(): Promise<void>;
}

/** Connects to the shared replica set with an isolated database. Call drop() in afterAll. */
export async function openTestDatabase(prefix?: string): Promise<TestDatabase> {
  const client = new MongoClient(mongoTestUri(), RUNTIME_ADAPTERS);
  await client.connect();
  const dbName = uniqueDbName(prefix);
  const db = client.db(dbName);
  return {
    client,
    db,
    dbName,
    async drop() {
      await db.dropDatabase();
      await client.close();
    },
  };
}
