import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { PremierePersistenceModule } from '../premieres/premiere-persistence.module';
import { MediaDeletionService } from './media-deletion.service';
import { DifficultyController, MediaController, VideoCategoryController } from './media.controller';
import { MediaRepository } from './media.repository';
import { MediaService } from './media.service';

@Module({
  imports: [AuditModule, PremierePersistenceModule],
  controllers: [VideoCategoryController, DifficultyController, MediaController],
  providers: [MediaRepository, MediaService, MediaDeletionService],
  exports: [MediaRepository],
})
export class MediaModule {}
