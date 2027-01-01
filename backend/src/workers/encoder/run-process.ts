import { spawn } from 'node:child_process';

export type EncoderErrorCode =
  | 'ENCODE_SOURCE_INVALID'
  | 'ENCODE_FAILED'
  | 'ENCODE_TIMEOUT'
  | 'ENCODE_OUTPUT_INVALID'
  | 'ENCODER_UNAVAILABLE';

export class EncoderError extends Error {
  constructor(
    readonly code: EncoderErrorCode,
    message: string = code,
    readonly stderr = '',
  ) {
    super(message);
    this.name = 'EncoderError';
  }
}

export interface RunProcessOptions {
  cwd?: string;
  timeoutMs?: number;
  heartbeat?: () => void;
  heartbeatIntervalMs?: number;
  spawnImpl?: typeof spawn;
}

export interface ProcessResult {
  stdout: string;
  stderr: string;
  code: number;
}

const MAX_STDERR = 64 * 1024;

export function runProcess(
  command: string,
  args: string[],
  options: RunProcessOptions = {},
): Promise<ProcessResult> {
  const spawnProcess = options.spawnImpl ?? spawn;
  const timeoutMs = options.timeoutMs ?? 6 * 60 * 60 * 1000;
  const heartbeatIntervalMs = options.heartbeatIntervalMs ?? 30_000;
  return new Promise((resolve, reject) => {
    let child: ReturnType<typeof spawn>;
    try {
      child = spawnProcess(command, args, { cwd: options.cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch {
      reject(new EncoderError('ENCODER_UNAVAILABLE', 'Encoder binary is unavailable'));
      return;
    }
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      callback();
    };
    if (!child.stdout || !child.stderr) {
      reject(new EncoderError('ENCODE_FAILED', 'Encoder process streams are unavailable'));
      return;
    }
    child.stdout.on('data', (chunk: Buffer | string) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer | string) => {
      if (stderr.length < MAX_STDERR) stderr += chunk.toString().slice(0, MAX_STDERR - stderr.length);
    });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);
    const heartbeat = options.heartbeat;
    heartbeat?.();
    const heartbeatTimer = heartbeat ? setInterval(heartbeat, heartbeatIntervalMs) : undefined;
    child.once('error', (error: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      finish(() =>
        reject(
          new EncoderError(
            error.code === 'ENOENT' ? 'ENCODER_UNAVAILABLE' : 'ENCODE_FAILED',
            error.code === 'ENOENT' ? 'Encoder binary is unavailable' : 'Encoder process failed',
            stderr,
          ),
        ),
      );
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      finish(() => {
        if (timedOut) {
          reject(new EncoderError('ENCODE_TIMEOUT', 'Encoder process timed out', stderr));
        } else if (code !== 0) {
          reject(new EncoderError('ENCODE_FAILED', 'Encoder process failed', stderr));
        } else {
          // The close handler rejects null before reaching this branch.
          /* istanbul ignore next */
          resolve({ stdout, stderr, code: code ?? 0 });
        }
      });
    });
  });
}
