import { loadConfig, type AppConfig } from '../../src/core/config/config.schema';
import { loadLocalEnvFile } from '../../src/core/config/load-local-env';
import { SystemClock, type Clock } from '../../src/core/clock/clock';
import { createMongoClient } from '../../src/core/database/mongo-client';
import { TransactionRunner } from '../../src/core/database/transaction-runner';
import { AppError } from '../../src/core/errors/app-error';
import { AuditRepository } from '../../src/modules/audit/audit.repository';
import { AuditService } from '../../src/modules/audit/audit.service';
import { MediaRepository } from '../../src/modules/media/media.repository';
import { FreeVideoRepository } from '../../src/modules/free-videos/free-video.repository';
import { FreeVideoService } from '../../src/modules/free-videos/free-video.service';
import { formatCliFailure } from '../../src/cli/cli-error';

function requireDevEnvironment(environment: string | undefined) {
  if (environment !== 'dev' && environment !== 'test') {
    throw new AppError(
      'DEV_FREE_VIDEO_ENV_REQUIRED',
      'Free-video seed is only available in dev or test',
      403,
    );
  }
}

export async function seedFreeVideos(config: AppConfig, clock: Clock) {
  requireDevEnvironment(config.APP_ENV);
  const client = createMongoClient(config, 'yoga-seed-free-videos');
  try {
    const db = client.db(config.MONGODB_DB);
    const videos = new FreeVideoService(
      new FreeVideoRepository(db),
      new MediaRepository(db),
      new TransactionRunner(client),
      clock,
      new AuditService(new AuditRepository(db), clock),
    );
    return await videos.seedDevFreeVideos();
  } finally {
    await client.close();
  }
}

async function main() {
  loadLocalEnvFile();
  requireDevEnvironment(process.env.APP_ENV);
  const { created, published } = await seedFreeVideos(loadConfig(process.env), new SystemClock());
  process.stdout.write(`Created ${created} free videos and published ${published}\n`);
}

if (require.main === module) {
  void main().catch((error: unknown) => {
    if (
      error instanceof AppError &&
      [
        'DEV_FREE_VIDEO_ENV_REQUIRED',
        'DEV_FREE_VIDEO_CATEGORIES_REQUIRED',
        'DEV_MEDIA_OWNER_REQUIRED',
      ].includes(error.code)
    ) {
      process.stderr.write(error.message + '\n');
      process.exitCode = error.code === 'DEV_FREE_VIDEO_ENV_REQUIRED' ? 2 : 1;
    } else {
      process.stderr.write(formatCliFailure('Free-video seed failed', error));
      process.exitCode = 1;
    }
  });
}
