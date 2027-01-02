import { NestFactory } from '@nestjs/core';
import { loadLocalEnvFile } from '../../src/core/config/load-local-env';
import { parseCliArgs } from '../../src/cli/cli-args';
import { JobsModule } from '../../src/jobs.module';
import { StudentPurgeService } from '../../src/modules/students/student-purge.service';
import { formatCliFailure } from '../../src/cli/cli-error';

export async function runPurgeNow(argv: string[]): Promise<number> {
  const parsed = parseCliArgs(argv, {
    script: 'dev:purge-now',
    required: ['account'],
    usage: "Usage: npm run dev:purge-now '--' --account <id>",
    hintFlag: 'account',
  });
  loadLocalEnvFile();
  if (process.env.APP_ENV !== 'dev' && process.env.APP_ENV !== 'test')
    throw new Error('Dev helper is allowed only in dev or test');
  const app = await NestFactory.createApplicationContext(JobsModule, { bufferLogs: true });
  try {
    const result = await app.get(StudentPurgeService).purge(parsed.account as string);
    process.stdout.write(`${result.purged ? 'Purged' : 'No purge performed'} ${parsed.account}\n`);
    return 0;
  } finally {
    await app.close();
  }
}

runPurgeNow(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    process.stderr.write(formatCliFailure('Purge failed', error));
    process.exitCode = 1;
  },
);
