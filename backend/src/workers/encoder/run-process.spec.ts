import process from 'node:process';
import { EncoderError, runProcess } from './run-process';

describe('FR-102 encoder process runner', () => {
  it('FR-102 kills a process at the timeout and returns ENCODE_TIMEOUT', async () => {
    await expect(
      runProcess(process.execPath, ['-e', 'setTimeout(() => {}, 10000)'], { timeoutMs: 20 }),
    ).rejects.toMatchObject<EncoderError>({
      code: 'ENCODE_TIMEOUT',
    });
  });

  it('FR-102 maps non-zero exit and missing binaries to typed errors', async () => {
    await expect(
      runProcess(process.execPath, ['-e', 'process.stderr.write("failure"); process.exit(3)']),
    ).rejects.toMatchObject({
      code: 'ENCODE_FAILED',
    });
    await expect(runProcess('__missing_ffmpeg_binary__', [])).rejects.toMatchObject({
      code: 'ENCODER_UNAVAILABLE',
    });
  });

  it('FR-102 caps captured stderr at 64 KB', async () => {
    const result = await runProcess(process.execPath, ['-e', 'process.stderr.write("x".repeat(100000))']);
    expect(result.stderr.length).toBe(64 * 1024);
  });
});
