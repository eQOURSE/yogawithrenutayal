import { createReadStream } from 'node:fs';
import { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import type { ObjectStorage } from '../../platform/storage/object-storage';
import { buildFfmpegArgs } from './ffmpeg-args';
import { probeMedia } from './probe';
import { planRenditions, type Rendition } from './renditions';
import { EncoderError, runProcess, type EncoderErrorCode } from './run-process';

const ENCODE_TIMEOUT_MS = 6 * 60 * 60 * 1000;
const MEDIA_ID = /^[a-f0-9]{24}$/;
const ENCODE_ID = /^[a-f0-9]{32,}$/;

export interface EncodeInput {
  mediaId: string;
  sourceKey: string;
  encodeId: string;
}

export interface EncodeDependencies {
  storage: ObjectStorage;
  heartbeat: () => void;
  runProcess?: typeof runProcess;
  onWorkDir?: (workDir: string) => void;
}

export interface EncodeResult {
  masterKey: string;
  outputPrefix: string;
  durationSeconds: number;
  renditions: Rendition[];
}

function encoderError(code: EncoderErrorCode, message: string = code): EncoderError {
  return new EncoderError(code, message);
}

function isEncoderError(error: unknown): error is EncoderError {
  return error instanceof EncoderError;
}

async function filesUnder(directory: string): Promise<string[]> {
  const files: string[] = [];
  const walk = async (current: string): Promise<void> => {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const absolute = join(current, entry.name);
      if (entry.isDirectory()) await walk(absolute);
      else if (entry.isFile()) files.push(absolute);
    }
  };
  await walk(directory);
  return files;
}

async function validateOutput(
  outputDir: string,
  planned: Rendition[],
  sourceDuration: number,
  execute: typeof runProcess,
): Promise<void> {
  const masterPath = join(outputDir, 'master.m3u8');
  const master = await readFile(masterPath, 'utf8').catch(() => {
    throw encoderError('ENCODE_OUTPUT_INVALID', 'Master playlist is missing');
  });
  const variants = master
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^\.\//, ''))
    .filter((line) => /^index_\d+\.m3u8$/.test(line));
  const expected = planned.map((_rendition, index) => `index_${index}.m3u8`);
  if (variants.length !== expected.length || variants.some((variant, index) => variant !== expected[index]))
    throw encoderError('ENCODE_OUTPUT_INVALID', 'Master playlist variants are invalid');
  let checkedDuration = false;
  for (const [index, variant] of variants.entries()) {
    const target = planned[index];
    // The variant list is checked against the plan immediately above, so this is defensive only.
    /* istanbul ignore next */
    if (!target) throw encoderError('ENCODE_OUTPUT_INVALID', 'Variant count is invalid');
    const playlistPath = join(outputDir, variant);
    const playlist = await readFile(playlistPath, 'utf8').catch(() => {
      throw encoderError('ENCODE_OUTPUT_INVALID', 'Variant playlist is missing');
    });
    const segments = playlist
      .split(/\r?\n/)
      .map((line) => line.trim().replace(/^\.\//, ''))
      .filter((line) => /^segment_\d+_\d+\.ts$/.test(line));
    if (segments.length === 0)
      throw encoderError('ENCODE_OUTPUT_INVALID', 'Variant playlist has no segments');
    for (const segment of segments) {
      await stat(join(outputDir, segment)).catch(() => {
        throw encoderError('ENCODE_OUTPUT_INVALID', 'Variant segment is missing');
      });
    }
    const probed = await probeMedia(playlistPath, execute, undefined).catch((error) => {
      if (isEncoderError(error)) throw error;
      throw encoderError('ENCODE_OUTPUT_INVALID', 'Variant probe failed');
    });
    if (probed.height !== target.height)
      throw encoderError('ENCODE_OUTPUT_INVALID', 'Variant height is invalid');
    if (!checkedDuration && Math.abs(probed.durationSeconds - sourceDuration) > 1)
      throw encoderError('ENCODE_OUTPUT_INVALID', 'Output duration is invalid');
    checkedDuration = true;
  }
}

async function normalizePlaylistReferences(outputDir: string): Promise<void> {
  for (const file of await filesUnder(outputDir)) {
    if (!file.endsWith('.m3u8')) continue;
    const text = await readFile(file, 'utf8');
    const normalized = text
      .split(/\r?\n/)
      .map((line) =>
        line.replace(/^.*[\\/](index_\d+\.m3u8)$/, '$1').replace(/^.*[\\/](segment_\d+_\d+\.ts)$/, '$1'),
      )
      .join('\n');
    await writeFile(file, normalized, 'utf8');
  }
}

function contentType(fileName: string): string {
  return fileName.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp2t';
}

export async function encodeMedia(
  input: EncodeInput,
  dependencies: EncodeDependencies,
): Promise<EncodeResult> {
  if (!MEDIA_ID.test(input.mediaId) || !ENCODE_ID.test(input.encodeId))
    throw encoderError('ENCODE_FAILED', 'Encoder identifiers are invalid');
  const execute = dependencies.runProcess ?? runProcess;
  const outputPrefix = `hls/${input.mediaId}/${input.encodeId}/`;
  const workDir = await mkdtemp(join(tmpdir(), 'yoga-encoder-'));
  dependencies.onWorkDir?.(workDir);
  const sourcePath = join(workDir, 'source.mp4');
  const outputDir = join(workDir, 'output');
  let uploadStarted = false;
  try {
    await mkdir(outputDir, { recursive: true });
    try {
      await dependencies.storage.downloadToFile(input.sourceKey, sourcePath);
    } catch {
      throw encoderError('ENCODE_SOURCE_INVALID', 'Source could not be downloaded');
    }
    let source;
    try {
      source = await probeMedia(sourcePath, execute, 'mov');
    } catch (error) {
      if (isEncoderError(error) && error.code === 'ENCODER_UNAVAILABLE') throw error;
      throw encoderError('ENCODE_SOURCE_INVALID', 'Source could not be probed');
    }
    if (
      source.majorBrand?.toLowerCase() === 'qt' ||
      source.width < 2 ||
      source.height < 2 ||
      !source.durationSeconds
    )
      throw encoderError('ENCODE_SOURCE_INVALID', 'Source MP4 is invalid');
    const planned = planRenditions(source.width, source.height);
    await execute(
      'ffmpeg',
      buildFfmpegArgs({ inputPath: sourcePath, outputDir, renditions: planned, hasAudio: source.hasAudio }),
      { cwd: outputDir, timeoutMs: ENCODE_TIMEOUT_MS, heartbeat: dependencies.heartbeat },
    );
    await normalizePlaylistReferences(outputDir);
    await validateOutput(outputDir, planned, source.durationSeconds, execute);
    const files = await filesUnder(outputDir);
    uploadStarted = true;
    for (const file of files) {
      const fileName = relative(outputDir, file).split(sep).join('/');
      await dependencies.storage.putObject(
        `${outputPrefix}${fileName}`,
        createReadStream(file),
        contentType(fileName),
      );
    }
    return {
      masterKey: `${outputPrefix}master.m3u8`,
      outputPrefix,
      durationSeconds: source.durationSeconds,
      renditions: planned,
    };
  } catch (error) {
    if (uploadStarted) await dependencies.storage.deletePrefix(outputPrefix).catch(() => undefined);
    if (isEncoderError(error)) throw error;
    throw encoderError('ENCODE_FAILED', 'Encoder failed');
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}
