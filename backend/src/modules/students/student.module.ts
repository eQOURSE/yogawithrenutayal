import { Module } from '@nestjs/common';
import { RateLimitModule } from '../../core/http/rate-limit/rate-limit.module';
import { ContentModule } from '../content/content.module';
import { IdentityModule } from '../identity/identity.module';
import { StudentController, StudentProfileController } from './student.controller';
import { StudentRepository } from './student.repository';
import { StudentService } from './student.service';
import { StudentAuthGuard } from './student-auth.guard';

@Module({
  imports: [IdentityModule, ContentModule, RateLimitModule],
  controllers: [StudentController, StudentProfileController],
  providers: [StudentRepository, StudentService, StudentAuthGuard],
  exports: [StudentRepository, StudentService, StudentAuthGuard],
})
export class StudentModule {}
