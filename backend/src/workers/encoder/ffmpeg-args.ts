import type { Rendition } from './renditions';
import { join, posix } from 'node:path';

export function outputPath(directory: string, fileName: string): string {
  const path = directory.startsWith('/') ? posix.join(directory, fileName) : join(directory, fileName);
  return /^[A-Za-z]:[\\/]/.test(path) ? path.replace(/\\/g, '/').replace(/#/g, '\\#') : path;
}

export interface FfmpegArgsInput {
  inputPath: string;
  outputDir: string;
  renditions: Rendition[];
  hasAudio: boolean;
}

export function buildFfmpegArgs(input: FfmpegArgsInput): string[] {
  const args = [
    '-protocol_whitelist',
    'file',
    '-f',
    'mov',
    '-nostdin',
    '-xerror',
    '-i',
    input.inputPath,
    '-map_metadata',
    '-1',
    '-map_chapters',
    '-1',
  ];
  const streamMap: string[] = [];
  for (const [index, rendition] of input.renditions.entries()) {
    args.push(
      '-map',
      '0:V:0',
      `-filter:v:${index}`,
      `scale=${rendition.width}:${rendition.height}`,
      `-b:v:${index}`,
      `${rendition.bandwidth / 1000}k`,
    );
    if (input.hasAudio) {
      args.push('-map', '0:a:0');
      streamMap.push(`v:${index},a:${index}`);
    } else {
      streamMap.push(`v:${index}`);
    }
  }
  args.push(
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
  );
  if (input.hasAudio) args.push('-c:a', 'aac', '-b:a', '128k');
  args.push(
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
    outputPath(input.outputDir, 'segment_%v_%05d.ts'),
    '-var_stream_map',
    streamMap.join(' '),
    outputPath(input.outputDir, 'index_%v.m3u8'),
  );
  return args;
}
