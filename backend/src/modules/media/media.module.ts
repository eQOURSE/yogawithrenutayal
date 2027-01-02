import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { PremierePersistenceModule } from '../premieres/premiere-persistence.module';
import { MediaDeletionService } from './media-deletion.service';
import { DifficultyController, MediaController, VideoCategoryController } from './media.controller';
import { MediaRepository } from './media.repository';
import { MediaService } from './media.service';
import { MediaUploadService } from './media-upload.service';
import { MediaUploadExpiryJob, MediaUploadJobsModule } from './media-upload-expiry.job';
import { JobsCoreModule } from '../../jobs/jobs-core.module';
import { StorageModule } from '../../platform/storage/storage.module';

@Module({
  imports: [AuditModule, PremierePersistenceModule, JobsCoreModule, StorageModule],
  controllers: [VideoCategoryController, DifficultyController, MediaController],
  providers: [
    MediaRepository,
    MediaService,
    MediaDeletionService,
    MediaUploadService,
    MediaUploadExpiryJob,
    MediaUploadJobsModule,
  ],
  exports: [MediaRepository, MediaService],
})
export class MediaModule {}
