import { Module } from '@nestjs/common';
import { RateLimitModule } from '../../core/http/rate-limit/rate-limit.module';
import { ContentModule } from '../content/content.module';
import { IdentityModule } from '../identity/identity.module';
import { StudentController } from './student.controller';
import { StudentRepository } from './student.repository';
import { StudentService } from './student.service';

@Module({
  imports: [IdentityModule, ContentModule, RateLimitModule],
  controllers: [StudentController],
  providers: [StudentRepository, StudentService],
})
export class StudentModule {}
