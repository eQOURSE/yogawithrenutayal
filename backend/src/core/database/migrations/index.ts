import { jobsMigration } from '../../../jobs/migrations/0001-jobs';
import type { Migration } from './migration-runner';
import { tokenExchangesMigration } from '../../../modules/identity/migrations/0002-token-exchanges';

/**
 * Ordered migration registry. Append new migrations; never edit or reorder one that
 * has been applied in any shared environment.
 */
export const MIGRATIONS: readonly Migration[] = [jobsMigration, tokenExchangesMigration];
