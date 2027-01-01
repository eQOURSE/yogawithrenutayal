import { mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { LocalDiskStorage } from '../../platform/storage/local-disk-storage';
import { encodeMedia } from './encoder';
import { runProcess } from './run-process';

const rootPromise = mkdtemp(join(tmpdir(), 'yoga-encoder-storage-'));
const secret = 'test-only-storage-signing-secret-0123456789';

async function makeFixture(directory: string, width: number, height: number, audio: boolean) {
  const source = join(directory, `${width}x${height}-${audio ? 'audio' : 'silent'}.mp4`);
  const args = ['-v', 'error', '-f', 'lavfi', '-i', `testsrc2=size=${width}x${height}:rate=12`];
  if (audio) args.push('-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100');
  args.push('-t', '4', '-c:v', 'libx264', '-preset', 'ultrafast');
  if (audio) args.push('-c:a', 'aac');
  args.push(source);
  await runProcess('ffmpeg', args);
  return source;
}

async function storage() {
  return new LocalDiskStorage({ root: await rootPromise, signingSecret: secret });
}

describe('FR-102 and FR-107 HLS encoder integration', () => {
  jest.setTimeout(180_000);

  it.each([
    ['landscape audio', 1280, 720, true, ['360p', '480p', '720p']],
    ['portrait silent', 720, 1280, false, ['360p', '480p', '720p']],
    ['small silent', 320, 240, false, ['source']],
  ])('FR-102 encodes %s through real FFmpeg', async (_name, width, height, audio, names) => {
    const directory = await mkdtemp(join(tmpdir(), 'yoga-encoder-fixture-'));
    const source = await makeFixture(directory, width, height, audio);
    const store = await storage();
    const sourceKey = `sources/encoder/${width}-${height}-${audio ? 'audio' : 'silent'}.mp4`;
    const sourceStream = Readable.from([await readFile(source)]);
    await store.putObject(sourceKey, sourceStream, 'video/mp4');
    const heartbeat = jest.fn();
    const result = await encodeMedia(
      { mediaId: 'a'.repeat(24), sourceKey, encodeId: `${width}${height}${audio ? '1' : '0'}`.repeat(5) },
      { storage: store, heartbeat, runProcess },
    );
    expect(result.renditions.map((rendition) => rendition.name)).toEqual(names);
    expect(result.durationSeconds).toBeCloseTo(4, 0);
    expect(await store.listKeys(result.outputPrefix)).toEqual(expect.arrayContaining([result.masterKey]));
    expect(heartbeat).toHaveBeenCalled();
  });

  it('FR-102 rejects corrupt MP4 input without outputs and removes its work folder', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'yoga-encoder-invalid-'));
    await writeFile(join(directory, 'invalid.mp4'), Buffer.from('not an mp4'));
    const store = await storage();
    let workDir: string | undefined;
    await store.putObject(
      'sources/encoder/invalid.mp4',
      Readable.from([Buffer.from('not an mp4')]),
      'video/mp4',
    );
    const result = encodeMedia(
      { mediaId: 'b'.repeat(24), sourceKey: 'sources/encoder/invalid.mp4', encodeId: 'c'.repeat(32) },
      { storage: store, heartbeat: jest.fn(), runProcess, onWorkDir: (path) => (workDir = path) },
    );
    await expect(result).rejects.toMatchObject({ code: 'ENCODE_SOURCE_INVALID' });
    await expect(
      store.listKeys('hls/bbbbbbbbbbbbbbbbbbbbbbbb/cccccccccccccccccccccccccccccccc/'),
    ).resolves.toEqual([]);
    await expect(stat(workDir as string)).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('FR-102 removes partial outputs after an upload failure', async () => {
    const store = await storage();
    const source = await mkdtemp(join(tmpdir(), 'yoga-encoder-failure-'));
    const file = await makeFixture(source, 320, 240, false);
    const sourceKey = 'sources/encoder/failure.mp4';
    await store.putObject(sourceKey, Readable.from([await readFile(file)]), 'video/mp4');
    const original = store.putObject.bind(store);
    let count = 0;
    let workDir: string | undefined;
    store.putObject = async (...args) => {
      count += 1;
      if (count > 1) throw new Error('simulated upload failure');
      return original(...args);
    };
    await expect(
      encodeMedia(
        { mediaId: 'd'.repeat(24), sourceKey, encodeId: 'e'.repeat(32) },
        { storage: store, heartbeat: jest.fn(), runProcess, onWorkDir: (path) => (workDir = path) },
      ),
    ).rejects.toMatchObject({ code: 'ENCODE_FAILED' });
    expect(await store.listKeys('hls/dddddddddddddddddddddddd/dddddddddddddddddddddddddddddddddd/')).toEqual(
      [],
    );
    await expect(stat(workDir as string)).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
