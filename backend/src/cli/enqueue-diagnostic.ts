import { SystemClock } from '../core/clock/clock';
import { loadConfig } from '../core/config/config.schema';
import { loadLocalEnvFile } from '../core/config/load-local-env';
import { createMongoClient } from '../core/database/mongo-client';
import { diagnosticDefinition } from '../jobs/diagnostic.job';
import { JobQueue } from '../jobs/job-queue';
import { formatCliFailure } from './cli-error';

async function main(key?: string): Promise<number> {
  loadLocalEnvFile();
  if (process.env.APP_ENV === 'staging' || process.env.APP_ENV === 'prod') {
    process.stderr.write('Diagnostic jobs can only be enqueued in dev or test\n');
    return 2;
  }

  const config = loadConfig(process.env);
  const client = createMongoClient(config, 'yoga-enqueue-diagnostic');
  try {
    const queue = new JobQueue(client.db(config.MONGODB_DB), new SystemClock(), config);
    const { jobId, created } = await queue.enqueue(
      diagnosticDefinition,
      { note: 'demo' },
      { dedupeKey: `system.diagnostic:${key ?? 'demo'}` },
    );
    process.stdout.write(`${created ? 'created' : 'exists'} ${jobId}\n`);
    return 0;
  } finally {
    await client.close();
  }
}

main(process.argv[2]).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    process.stderr.write(formatCliFailure('Diagnostic enqueue failed', error));
    process.exitCode = 1;
  },
);
