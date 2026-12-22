import { loadConfig } from '../../src/core/config/config.schema';
import { loadLocalEnvFile } from '../../src/core/config/load-local-env';
import { SystemClock } from '../../src/core/clock/clock';
import { createMongoClient } from '../../src/core/database/mongo-client';
import { AuditRepository } from '../../src/modules/audit/audit.repository';
import { AuditService } from '../../src/modules/audit/audit.service';
import { MediaRepository } from '../../src/modules/media/media.repository';
import { MediaService } from '../../src/modules/media/media.service';
import { TransactionRunner } from '../../src/core/database/transaction-runner';
import { formatCliFailure } from '../../src/cli/cli-error';

async function main(): Promise<number> {
  loadLocalEnvFile();
  if (process.env.APP_ENV !== 'dev' && process.env.APP_ENV !== 'test') {
    process.stderr.write('Media seed is only available in dev or test\n');
    return 2;
  }
  const config = loadConfig(process.env);
  const client = createMongoClient(config, 'yoga-seed-media');
  try {
    const clock = new SystemClock();
    const repository = new MediaRepository(client.db(config.MONGODB_DB));
    const audit = new AuditService(new AuditRepository(client.db(config.MONGODB_DB)), clock);
    const service = new MediaService(repository, new TransactionRunner(client), clock, audit);
    const result = await service.seedDevMedia();
    process.stdout.write(
      `Seeded ${result.categories} categories, ${result.difficulties} difficulty levels and ${result.assets} media assets\n`,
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
    process.stderr.write(formatCliFailure('Media seed failed', error));
    process.exitCode = 1;
  },
);
