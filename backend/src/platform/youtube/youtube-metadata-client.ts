import { z } from 'zod';
import { AppError } from '../../core/errors/app-error';
import { cleanText } from '../../core/http/clean-text';

export const YOUTUBE_METADATA_CLIENT = 'YOUTUBE_METADATA_CLIENT';

export interface YouTubeMetadata {
  youtubeVideoId: string;
  title: string;
  description: string;
  durationSeconds?: number;
}

export interface YouTubeMetadataClient {
  lookup(videoId: string): Promise<YouTubeMetadata>;
}

const videoResponse = z.object({
  items: z.array(
    z.object({
      snippet: z.object({ title: z.string(), description: z.string() }),
      contentDetails: z.object({ duration: z.string().optional() }).optional(),
      status: z.object({ privacyStatus: z.string(), embeddable: z.boolean() }),
    }),
  ),
});

const durationPattern = /^P(?=\d|T)(?:(\d+)D)?(?:T(?=\d)(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/;

function durationInSeconds(value: string | undefined) {
  const duration = value?.match(durationPattern);
  if (!duration) return undefined;
  const [, days = '0', hours = '0', minutes = '0', seconds = '0'] = duration;
  const total = Number(days) * 86400 + Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
  return Number.isSafeInteger(total) ? total : undefined;
}

export class GoogleYouTubeMetadataClient implements YouTubeMetadataClient {
  constructor(
    private readonly key: string,
    private readonly logger: { warn(record: { status: number | undefined }): void },
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async lookup(videoId: string): Promise<YouTubeMetadata> {
    const video = await this.fetchVideo(videoId);
    if (!video) throw new AppError('YOUTUBE_VIDEO_NOT_FOUND', 'YouTube video could not be found', 422);
    if (video.status.privacyStatus === 'private' || video.status.embeddable === false) {
      throw new AppError(
        'YOUTUBE_VIDEO_NOT_EMBEDDABLE',
        'YouTube video is private or cannot be embedded',
        422,
      );
    }
    const durationSeconds = durationInSeconds(video.contentDetails?.duration);
    return {
      youtubeVideoId: videoId,
      title: cleanText(video.snippet.title, false).slice(0, 150).trimEnd(),
      description: cleanText(video.snippet.description, true).slice(0, 5000).trimEnd(),
      ...(durationSeconds === undefined ? {} : { durationSeconds }),
    };
  }

  private async fetchVideo(videoId: string) {
    const url = new URL('https://youtube.googleapis.com/youtube/v3/videos');
    url.searchParams.set('part', 'snippet,contentDetails,status');
    url.searchParams.set('id', videoId);
    let status: number | undefined;
    try {
      const response = await this.fetcher(url, {
        headers: { 'X-Goog-Api-Key': this.key },
        signal: AbortSignal.timeout(5000),
        redirect: 'error',
      });
      status = response.status;
      if (!response.ok) throw new Error('YouTube returned an unsuccessful status');
      return videoResponse.parse(await response.json()).items[0];
    } catch {
      this.logger.warn({ status });
      throw new AppError('YOUTUBE_LOOKUP_FAILED', 'YouTube metadata lookup failed', 502);
    }
  }
}
