import process from 'node:process';
import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { runProcess } from './run-process';

describe('FR-102 encoder process runner', () => {
  it('FR-102 kills a process at the timeout and returns ENCODE_TIMEOUT', async () => {
    await expect(
      runProcess(process.execPath, ['-e', 'setTimeout(() => {}, 10000)'], { timeoutMs: 20 }),
    ).rejects.toMatchObject({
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

  it('FR-102 maps synchronous spawn failures, missing streams and process errors', async () => {
    await expect(
      runProcess('ffmpeg', [], {
        spawnImpl: () => {
          throw new Error('spawn');
        },
      }),
    ).rejects.toMatchObject({
      code: 'ENCODER_UNAVAILABLE',
    });
    const missingStreams = new EventEmitter() as EventEmitter & Partial<ChildProcess>;
    await expect(
      runProcess('ffmpeg', [], { spawnImpl: (() => missingStreams) as never }),
    ).rejects.toMatchObject({ code: 'ENCODE_FAILED' });
    const child = new EventEmitter() as EventEmitter & Partial<ChildProcess>;
    child.stdout = new EventEmitter() as never;
    child.stderr = new EventEmitter() as never;
    child.kill = jest.fn() as never;
    const errorPromise = runProcess('ffmpeg', [], {
      spawnImpl: (() => {
        setImmediate(() => child.emit('error', { code: 'ENOENT' }));
        return child;
      }) as never,
    });
    await expect(errorPromise).rejects.toMatchObject({ code: 'ENCODER_UNAVAILABLE' });
  });

  it('FR-102 handles non-ENOENT errors and a null exit code', async () => {
    const child = new EventEmitter() as EventEmitter & Partial<ChildProcess>;
    child.stdout = new EventEmitter() as never;
    child.stderr = new EventEmitter() as never;
    child.kill = jest.fn() as never;
    const errorPromise = runProcess('ffmpeg', [], {
      spawnImpl: (() => {
        setImmediate(() => child.emit('error', { code: 'EACCES' }));
        return child;
      }) as never,
    });
    await expect(errorPromise).rejects.toMatchObject({ code: 'ENCODE_FAILED' });
    const success = new EventEmitter() as EventEmitter & Partial<ChildProcess>;
    success.stdout = new EventEmitter() as never;
    success.stderr = new EventEmitter() as never;
    success.kill = jest.fn() as never;
    const successPromise = runProcess('ffmpeg', [], {
      spawnImpl: (() => {
        setImmediate(() => success.emit('close', 0));
        return success;
      }) as never,
    });
    await expect(successPromise).resolves.toMatchObject({ code: 0 });
  });
});
