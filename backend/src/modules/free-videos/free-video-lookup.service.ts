import { Inject, Injectable } from '@nestjs/common';
import type { AppConfig } from '../../core/config/config.schema';
import { APP_CONFIG } from '../../core/config/config.tokens';
import { AppError } from '../../core/errors/app-error';
import {
  YOUTUBE_METADATA_CLIENT,
  type YouTubeMetadataClient,
} from '../../platform/youtube/youtube-metadata-client';
import { parseYouTubeVideoId } from './free-video-link';

@Injectable()
export class FreeVideoLookupService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(YOUTUBE_METADATA_CLIENT) private readonly client: YouTubeMetadataClient,
  ) {}

  lookup(url: string) {
    const videoId = parseYouTubeVideoId(url);
    if (!this.config.YOUTUBE_API_KEY) {
      throw new AppError('YOUTUBE_LOOKUP_UNAVAILABLE', 'YouTube metadata lookup is unavailable', 503);
    }
    return this.client.lookup(videoId);
  }
}
