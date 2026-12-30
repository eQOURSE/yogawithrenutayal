import { mediaMigration } from '../../../modules/media/migrations/0010-media';
import { premieresMigration } from '../../../modules/premieres/migrations/0011-premieres';
import { freeVideosMigration } from '../../../modules/free-videos/migrations/0012-free-videos';
import { jobsMigration } from '../../../jobs/migrations/0001-jobs';
import type { Migration } from './migration-runner';
import { tokenExchangesMigration } from '../../../modules/identity/migrations/0002-token-exchanges';
import { staffMigration } from '../../../modules/staff/migrations/0003-staff';
import { rolesMigration } from '../../../modules/staff/migrations/0004-roles';
import { auditMigration } from '../../../modules/audit/migrations/0005-audit';
import { contentMigration } from '../../../modules/content/migrations/0006-content';
import { studentsMigration } from '../../../modules/students/migrations/0007-students';
import { studentAdminMigration } from '../../../modules/students/migrations/0008-student-admin';
import { deletionMigration } from '../../../modules/students/migrations/0009-deletion';
import { mediaUploadsMigration } from '../../../modules/media/migrations/0013-media-uploads';

/**
 * Ordered migration registry. Append new migrations; never edit or reorder one that
 * has been applied in any shared environment.
 */
export const MIGRATIONS: readonly Migration[] = [
  jobsMigration,
  tokenExchangesMigration,
  staffMigration,
  rolesMigration,
  auditMigration,
  contentMigration,
  studentsMigration,
  studentAdminMigration,
  deletionMigration,
  mediaMigration,
  premieresMigration,
  freeVideosMigration,
  mediaUploadsMigration,
];
