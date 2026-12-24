import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { DifficultyController, MediaController, VideoCategoryController } from './media.controller';
import { MediaRepository } from './media.repository';
import { MediaService } from './media.service';

@Module({
  imports: [AuditModule],
  controllers: [VideoCategoryController, DifficultyController, MediaController],
  providers: [MediaRepository, MediaService],
  exports: [MediaRepository],
})
export class MediaModule {}
