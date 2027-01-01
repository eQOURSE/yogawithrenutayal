import { buildFfmpegArgs, outputPath } from './ffmpeg-args';
import { planRenditions } from './renditions';
import { join } from 'node:path';

describe('FR-102 and FR-107 FFmpeg arguments', () => {
  it.each([
    ['FR-102 Windows drive path', 'C:\\work\\hls', 'segment_0.ts', 'C:/work/hls/segment_0.ts'],
    ['FR-102 Windows path escapes hash', 'C:\\work\\#hls', 'index_0.m3u8', 'C:/work/\\#hls/index_0.m3u8'],
    ['FR-102 POSIX path', '/tmp/hls', 'index_0.m3u8', '/tmp/hls/index_0.m3u8'],
  ])('%s stays an argv path without shell expansion', (_name, directory, fileName, expected) => {
    expect(outputPath(directory, fileName)).toBe(expected);
  });

  it('FR-102 builds the exact audio HLS argv for a 720p source', () => {
    const inputPath = 'tmp/source.mp4';
    const outputDir = 'tmp/hls-output';
    const args = buildFfmpegArgs({
      inputPath,
      outputDir,
      renditions: planRenditions(1280, 720),
      hasAudio: true,
    });
    expect(args).toEqual([
      '-protocol_whitelist',
      'file',
      '-f',
      'mov',
      '-nostdin',
      '-xerror',
      '-i',
      inputPath,
      '-map_metadata',
      '-1',
      '-map_chapters',
      '-1',
      '-map',
      '0:V:0',
      '-filter:v:0',
      'scale=640:360',
      '-b:v:0',
      '800k',
      '-map',
      '0:a:0',
      '-map',
      '0:V:0',
      '-filter:v:1',
      'scale=854:480',
      '-b:v:1',
      '1400k',
      '-map',
      '0:a:0',
      '-map',
      '0:V:0',
      '-filter:v:2',
      'scale=1280:720',
      '-b:v:2',
      '2800k',
      '-map',
      '0:a:0',
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-pix_fmt',
      'yuv420p',
      '-flags:v',
      '+cgop',
      '-sc_threshold',
      '0',
      '-force_key_frames',
      'expr:gte(t,n_forced*6)',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-f',
      'hls',
      '-hls_time',
      '6',
      '-hls_playlist_type',
      'vod',
      '-hls_flags',
      'independent_segments',
      '-master_pl_name',
      'master.m3u8',
      '-hls_segment_filename',
      join('tmp/hls-output', 'segment_%v_%05d.ts'),
      '-var_stream_map',
      'v:0,a:0 v:1,a:1 v:2,a:2',
      join('tmp/hls-output', 'index_%v.m3u8'),
    ]);
  });

  it('FR-102 builds no audio mapping and keeps an input path as one argv item', () => {
    const inputPath = 'tmp/source $;&.mp4';
    const args = buildFfmpegArgs({
      inputPath,
      outputDir: 'tmp/hls-output',
      renditions: planRenditions(1280, 720),
      hasAudio: false,
    });
    expect(args.filter((arg) => arg === inputPath)).toEqual([inputPath]);
    expect(args).not.toContain('0:a:0');
    expect(args).toContain('v:0 v:1 v:2');
    expect(args).not.toContain('&&');
  });
});
