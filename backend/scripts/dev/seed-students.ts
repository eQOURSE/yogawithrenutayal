import { loadConfig } from '../../src/core/config/config.schema';
import { loadLocalEnvFile } from '../../src/core/config/load-local-env';
import { isDevSeedEnvironment } from '../../src/cli/dev-seed-environment';
import { SystemClock } from '../../src/core/clock/clock';
import { createMongoClient } from '../../src/core/database/mongo-client';
import { TransactionRunner } from '../../src/core/database/transaction-runner';
import { formatCliFailure } from '../../src/cli/cli-error';
import { AuditRepository } from '../../src/modules/audit/audit.repository';
import { AuditService } from '../../src/modules/audit/audit.service';
import { ContentRepository } from '../../src/modules/content/content.repository';
import { StaffRepository } from '../../src/modules/staff/staff.repository';
import { StudentAdminService } from '../../src/modules/students/student-admin.service';
import { StudentRepository } from '../../src/modules/students/student.repository';

async function main(): Promise<number> {
  loadLocalEnvFile();
  if (!isDevSeedEnvironment(process.env.APP_ENV)) {
    process.stderr.write('Student seed is only available in dev or test\n');
    return 2;
  }
  const config = loadConfig(process.env);
  const client = createMongoClient(config, 'yoga-seed-students');
  try {
    const clock = new SystemClock();
    const db = client.db(config.MONGODB_DB);
    const service = new StudentAdminService(
      new StudentRepository(db),
      new TransactionRunner(client),
      clock,
      new AuditService(new AuditRepository(db), clock),
      new StaffRepository(db),
      new ContentRepository(db),
    );
    const result = await service.seedDevStudents();
    process.stdout.write(
      `Seeded ${result.created} students (${result.active} active, ${result.suspended} suspended, ${result.pendingDeletion} pending deletion)\n`,
    );
    return 0;
  } finally {
    await client.close();
  }
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    process.stderr.write(formatCliFailure('Student seed failed', error));
    process.exitCode = 1;
  },
);
