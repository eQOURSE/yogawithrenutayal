import { runProcess } from './run-process';

async function main(): Promise<void> {
  await runProcess('ffmpeg', ['-version'], { timeoutMs: 10_000 });
  await runProcess('ffprobe', ['-version'], { timeoutMs: 10_000 });
}

if (require.main === module) {
  main().catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.name : 'EncoderUnavailable'}\n`);
    process.exitCode = 1;
  });
}
