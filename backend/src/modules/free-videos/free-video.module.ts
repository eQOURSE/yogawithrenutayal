import { Logger, Module } from '@nestjs/common';
import type { AppConfig } from '../../core/config/config.schema';
import { APP_CONFIG } from '../../core/config/config.tokens';
import {
  GoogleYouTubeMetadataClient,
  YOUTUBE_METADATA_CLIENT,
} from '../../platform/youtube/youtube-metadata-client';
import { AuditModule } from '../audit/audit.module';
import { MediaModule } from '../media/media.module';
import { AdminFreeVideoController, StudentFreeVideoController } from './free-video.controller';
import { FreeVideoRepository } from './free-video.repository';
import { FreeVideoService } from './free-video.service';
import { FreeVideoLookupService } from './free-video-lookup.service';

@Module({
  imports: [AuditModule, MediaModule],
  controllers: [AdminFreeVideoController, StudentFreeVideoController],
  providers: [
    FreeVideoRepository,
    FreeVideoService,
    FreeVideoLookupService,
    {
      provide: YOUTUBE_METADATA_CLIENT,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        new GoogleYouTubeMetadataClient(
          config.YOUTUBE_API_KEY ?? '',
          new Logger(GoogleYouTubeMetadataClient.name),
        ),
    },
  ],
})
export class FreeVideoModule {}
