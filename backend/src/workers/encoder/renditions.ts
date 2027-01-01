export interface Rendition {
  name: string;
  width: number;
  height: number;
  bandwidth: number;
}

export const RENDITION_PROFILES = [
  { name: '360p', width: 640, height: 360, bandwidth: 800_000 },
  { name: '480p', width: 854, height: 480, bandwidth: 1_400_000 },
  { name: '720p', width: 1280, height: 720, bandwidth: 2_800_000 },
  { name: '1080p', width: 1920, height: 1080, bandwidth: 5_000_000 },
] as const;

function evenDown(value: number): number {
  return Math.max(2, Math.floor(value / 2) * 2);
}

function evenRound(value: number): number {
  return Math.max(2, Math.round(value / 2) * 2);
}

export function planRenditions(width: number, height: number, rotation = 0): Rendition[] {
  const quarterTurn = Math.abs(rotation) % 180 === 90;
  const sourceWidth = quarterTurn ? height : width;
  const sourceHeight = quarterTurn ? width : height;
  const shortSide = Math.min(sourceWidth, sourceHeight);
  const portrait = sourceWidth < sourceHeight;
  const eligible = RENDITION_PROFILES.filter((profile) => profile.height <= shortSide);
  if (eligible.length === 0) {
    return [
      {
        name: 'source',
        width: evenDown(sourceWidth),
        height: evenDown(sourceHeight),
        bandwidth: RENDITION_PROFILES[0].bandwidth,
      },
    ];
  }
  return eligible.map((profile) => {
    const targetWidth = portrait ? profile.height : profile.width;
    const targetHeight = portrait ? profile.width : profile.height;
    const scale = Math.min(1, targetWidth / sourceWidth, targetHeight / sourceHeight);
    return {
      name: profile.name,
      width: evenRound(sourceWidth * scale),
      height: evenRound(sourceHeight * scale),
      bandwidth: profile.bandwidth,
    };
  });
}
