import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../../src/core/config/config.schema';
import { GoogleYouTubeMetadataClient } from '../../src/platform/youtube/youtube-metadata-client';

const key = 'test-adapter-key';
const videoId = 'xYz123ab_-Q';
const mockFetch = () => jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>();
const resource = {
  snippet: { title: '  \u0000Breathe slowly  ', description: ' \n \u0000Keep\tgoing\nthrough. ' },
  contentDetails: { duration: 'P1DT2H3M4S' },
  status: { privacyStatus: 'public', embeddable: true },
};

function adapter(fetcher: typeof fetch, warn: (record: unknown) => void = jest.fn()) {
  return new GoogleYouTubeMetadataClient(key, { warn }, fetcher);
}

describe('FR-028 YouTube API metadata', () => {
  it('sends the key only in a header, applies the timeout and returns normalized metadata', async () => {
    const fetcher = mockFetch().mockResolvedValue(Response.json({ items: [resource] }));
    const warn = jest.fn();
    const timeout = jest.spyOn(AbortSignal, 'timeout');
    try {
      const result = await adapter(fetcher, warn).lookup(videoId);
      expect(result).toEqual({
        youtubeVideoId: videoId,
        title: 'Breathe slowly',
        description: 'Keep\tgoing\nthrough.',
        durationSeconds: 93784,
      });
      expect(timeout).toHaveBeenCalledWith(5000);
      expect(fetcher).toHaveBeenCalledTimes(1);
      const [destination, init] = fetcher.mock.calls[0]!;
      const url = new URL(destination instanceof Request ? destination.url : destination);
      expect(url.origin + url.pathname).toBe('https://youtube.googleapis.com/youtube/v3/videos');
      expect(Object.fromEntries(url.searchParams.entries())).toEqual({
        part: 'snippet,contentDetails,status',
        id: videoId,
      });
      expect(url.href).not.toContain(key);
      expect(new Headers(init?.headers).get('X-Goog-Api-Key')).toBe(key);
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      timeout.mockRestore();
    }
  });

  it('truncates text, supports unlisted videos, and omits an invalid duration', async () => {
    const data = {
      snippet: { title: ` ${'a'.repeat(151)} `, description: ` ${'b'.repeat(5001)} ` },
      contentDetails: { duration: 'not-iso' },
      status: { privacyStatus: 'unlisted', embeddable: true },
    };
    const fetcher = mockFetch().mockResolvedValue(Response.json({ items: [data] }));
    expect(await adapter(fetcher).lookup(videoId)).toEqual({
      youtubeVideoId: videoId,
      title: 'a'.repeat(150),
      description: 'b'.repeat(5000),
    });
    for (const [duration, seconds] of [
      ['PT1M', 60],
      ['PT7S', 7],
      [undefined, undefined],
      ['PT9999999999999999999S', undefined],
    ] as const) {
      const item = { ...resource, contentDetails: duration === undefined ? undefined : { duration } };
      fetcher.mockResolvedValueOnce(Response.json({ items: [item] }));
      expect((await adapter(fetcher).lookup(videoId)).durationSeconds).toBe(seconds);
    }
  });

  it.each([
    [[], 'YOUTUBE_VIDEO_NOT_FOUND'],
    [
      [{ ...resource, status: { ...resource.status, privacyStatus: 'private' } }],
      'YOUTUBE_VIDEO_NOT_EMBEDDABLE',
    ],
    [[{ ...resource, status: { ...resource.status, embeddable: false } }], 'YOUTUBE_VIDEO_NOT_EMBEDDABLE'],
  ])('reports the provider visibility result as %j (%s)', async (items, code) => {
    const fetcher = mockFetch().mockResolvedValue(Response.json({ items }));
    await expect(adapter(fetcher).lookup(videoId)).rejects.toMatchObject({
      status: 422,
      code,
    });
  });

  it.each(['timeout', 'network', 'status'] as const)(
    'maps a %s failure to 502 and logs only status',
    async (failure) => {
      const fetcher = mockFetch();
      const warn = jest.fn();
      if (failure === 'status')
        fetcher.mockResolvedValue(new Response(`Private response: ${key}`, { status: 429 }));
      else if (failure === 'timeout')
        fetcher.mockRejectedValue(new DOMException(`Private timeout: ${key}`, 'TimeoutError'));
      else fetcher.mockRejectedValue(new Error(`Private network error: ${key}`));
      await expect(adapter(fetcher, warn).lookup(videoId)).rejects.toMatchObject({
        status: 502,
        code: 'YOUTUBE_LOOKUP_FAILED',
      });
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls).toEqual([[{ status: failure === 'status' ? 429 : undefined }]]);
      expect(JSON.stringify(warn.mock.calls)).not.toContain(key);
    },
  );

  it('retains a configured key and accepts a missing or empty key', () => {
    const env = {
      APP_ENV: 'test',
      MONGODB_URI: 'mongodb://127.0.0.1:1',
      MONGODB_DB: 'test',
      FIREBASE_PROJECT_ID: 'test',
      STAFF_CSRF_SECRET: 'test-only-csrf-value-012345678901234567',
      STORAGE_DRIVER: 'local',
      LOCAL_STORAGE_ROOT: join(tmpdir(), 'yoga-test-storage'),
      STORAGE_SIGNING_SECRET: 'test-storage-signing-secret-0123456789012345',
    };
    expect(loadConfig({ ...env, YOUTUBE_API_KEY: key })).toHaveProperty('YOUTUBE_API_KEY', key);
    expect(loadConfig(env).YOUTUBE_API_KEY).toBeUndefined();
    expect(loadConfig({ ...env, YOUTUBE_API_KEY: '' }).YOUTUBE_API_KEY).toBeUndefined();
  });
});
