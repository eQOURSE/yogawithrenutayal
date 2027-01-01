import { Module } from '@nestjs/common';
import { RateLimitModule } from '../../core/http/rate-limit/rate-limit.module';
import { AuditModule } from '../audit/audit.module';
import {
  FaqCategoryController,
  FaqController,
  PolicyController,
  PublicContentController,
} from './content.controller';
import { ContentRepository } from './content.repository';
import { ContentService } from './content.service';

@Module({
  imports: [RateLimitModule, AuditModule],
  controllers: [PublicContentController, FaqCategoryController, FaqController, PolicyController],
  providers: [ContentRepository, ContentService],
  exports: [ContentRepository, ContentService],
})
export class ContentModule {}
