import { planRenditions } from './renditions';

describe('FR-102 rendition planning', () => {
  it.each([
    [1920, 1080, ['360p', '480p', '720p', '1080p']],
    [1280, 720, ['360p', '480p', '720p']],
    [854, 480, ['360p', '480p']],
    [1080, 1920, ['360p', '480p', '720p', '1080p']],
  ])('FR-102 selects the correct renditions for %sx%s', (width, height, names) => {
    expect(planRenditions(width, height).map((rendition) => rendition.name)).toEqual(names);
  });

  it('FR-102 swaps portrait dimensions and never upscales', () => {
    expect(planRenditions(1080, 1920).map(({ width, height }) => [width, height])).toEqual([
      [360, 640],
      [480, 854],
      [720, 1280],
      [1080, 1920],
    ]);
    for (const rendition of planRenditions(1080, 1920)) {
      expect(rendition.width).toBeLessThanOrEqual(1080);
      expect(rendition.height).toBeLessThanOrEqual(1920);
    }
  });

  it('FR-102 applies rotation before planning and rounds a small odd source down to even dimensions', () => {
    expect(planRenditions(1920, 1080, 90).map(({ width, height }) => [width, height])).toEqual([
      [360, 640],
      [480, 854],
      [720, 1280],
      [1080, 1920],
    ]);
    expect(planRenditions(427, 241)).toEqual([
      { name: 'source', width: 426, height: 240, bandwidth: 800000 },
    ]);
  });
});
