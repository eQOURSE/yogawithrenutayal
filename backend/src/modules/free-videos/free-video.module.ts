import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { MediaModule } from '../media/media.module';
import { AdminFreeVideoController, StudentFreeVideoController } from './free-video.controller';
import { FreeVideoRepository } from './free-video.repository';
import { FreeVideoService } from './free-video.service';

@Module({
  imports: [AuditModule, MediaModule],
  controllers: [AdminFreeVideoController, StudentFreeVideoController],
  providers: [FreeVideoRepository, FreeVideoService],
})
export class FreeVideoModule {}
