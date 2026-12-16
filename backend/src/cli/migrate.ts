import { SystemClock } from '../core/clock/clock';
import { loadConfig } from '../core/config/config.schema';
import { loadLocalEnvFile } from '../core/config/load-local-env';
import { createMongoClient } from '../core/database/mongo-client';
import { MIGRATIONS } from '../core/database/migrations';
import { MigrationRunner } from '../core/database/migrations/migration-runner';
import { formatCliFailure } from './cli-error';

const USAGE = 'Usage: migrate <up | down [steps] | status>';

function print(line: string): void {
  process.stdout.write(`${line}\n`);
}

/**
 * Applies or reverts schema migrations. Runs before traffic switches during deploys
 * (Task 7). Uses the same MONGODB_URI and MONGODB_DB as the process it prepares.
 */
async function main(argv: string[]): Promise<number> {
  const [command, stepsArg] = argv;
  if (command !== 'up' && command !== 'down' && command !== 'status') {
    print(USAGE);
    return 2;
  }
  loadLocalEnvFile();
  const config = loadConfig(process.env);
  const client = createMongoClient(config, 'yoga-migrate');
  const clock = new SystemClock();
  try {
    const runner = new MigrationRunner(client.db(config.MONGODB_DB), MIGRATIONS, () => clock.now());
    if (command === 'status') {
      for (const s of await runner.status()) print(`${s.applied ? '[x]' : '[ ]'} ${s.version} ${s.name}`);
    } else if (command === 'up') {
      const applied = await runner.up();
      print(applied.length ? `Applied ${applied.join(', ')}` : 'No pending migrations');
    } else {
      const reverted = await runner.down(stepsArg ? Number(stepsArg) : 1);
      print(reverted.length ? `Reverted ${reverted.join(', ')}` : 'Nothing to revert');
    }
    return 0;
  } finally {
    await client.close();
  }
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    process.stderr.write(formatCliFailure('Migration failed', error));
    process.exitCode = 1;
  },
);
