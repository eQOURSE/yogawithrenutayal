import { runProcess, type ProcessResult } from './run-process';

export interface ProbeResult {
  width: number;
  height: number;
  hasAudio: boolean;
  durationSeconds: number;
  majorBrand?: string;
  rotation: number;
}

interface ProbeStream {
  codec_type?: string;
  width?: number;
  height?: number;
  disposition?: { attached_pic?: number };
  side_data_list?: { rotation?: number }[];
}

interface ProbeJson {
  streams?: ProbeStream[];
  format?: { duration?: string; tags?: { major_brand?: string } };
}

export async function probeMedia(
  filePath: string,
  execute: typeof runProcess = runProcess,
  format: 'mov' | undefined = undefined,
): Promise<ProbeResult> {
  const args = ['-v', 'error', '-protocol_whitelist', 'file'];
  if (format) args.push('-f', format);
  args.push(
    '-show_entries',
    'stream=codec_type,width,height:stream_disposition=attached_pic:stream_side_data=rotation:format=duration:format_tags=major_brand',
    '-of',
    'json',
    filePath,
  );
  const result: ProcessResult = await execute('ffprobe', args);
  let metadata: ProbeJson;
  try {
    metadata = JSON.parse(result.stdout) as ProbeJson;
  } catch {
    throw new Error('ffprobe returned invalid metadata');
  }
  const video = metadata.streams?.find(
    (stream) => stream.codec_type === 'video' && !stream.disposition?.attached_pic,
  );
  const rotation = video?.side_data_list?.find((data) => data.rotation !== undefined)?.rotation ?? 0;
  const quarterTurn = Math.abs(rotation) % 180 === 90;
  return {
    width: quarterTurn ? (video?.height ?? 0) : (video?.width ?? 0),
    height: quarterTurn ? (video?.width ?? 0) : (video?.height ?? 0),
    hasAudio: metadata.streams?.some((stream) => stream.codec_type === 'audio') ?? false,
    durationSeconds: Number(metadata.format?.duration ?? 0),
    majorBrand: metadata.format?.tags?.major_brand,
    rotation,
  };
}
