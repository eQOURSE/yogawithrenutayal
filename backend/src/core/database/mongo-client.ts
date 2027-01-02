import os from 'node:os';
import { MongoClient, MongoClientOptions } from 'mongodb';
import type { AppConfig } from '../config/config.schema';

/**
 * Driver 7.10 loads `os` with a dynamic import() by default. Jest's CommonJS sandbox
 * rejects dynamic imports, the driver squashes the error, and the server then refuses
 * the handshake for missing client metadata. Supplying the adapter explicitly (a
 * public driver option) behaves identically in production and in tests.
 */
export const RUNTIME_ADAPTERS: Pick<MongoClientOptions, 'runtimeAdapters'> = { runtimeAdapters: { os } };

/**
 * One client per process. The API, jobs process and encoder connect with separate
 * database users (separate MONGODB_URI secrets) so each has only the privileges it
 * needs. The client connects lazily on first use, so the API can boot and report
 * not-ready while the database is unreachable.
 */
export function createMongoClient(config: AppConfig, appName: string): MongoClient {
  return new MongoClient(config.MONGODB_URI, {
    ...RUNTIME_ADAPTERS,
    appName,
    serverSelectionTimeoutMS: config.MONGODB_SERVER_SELECTION_TIMEOUT_MS,
    retryWrites: true,
    retryReads: true,
    writeConcern: { w: 'majority' },
    readConcern: { level: 'majority' },
  });
}
