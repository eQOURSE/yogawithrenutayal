import { Module } from '@nestjs/common';
import { ClockModule } from './core/clock/clock.module';
import { ConfigModule } from './core/config/config.module';
import { MongoModule } from './core/database/mongo.module';
import { HttpCoreModule } from './core/http/http-core.module';
import { LoggingModule } from './core/logging/logging.module';
import { JobsCoreModule } from './jobs/jobs-core.module';
import { HealthModule } from './modules/health/health.module';
import { IdentityModule } from './modules/identity/identity.module';
import { RateLimitModule } from './core/http/rate-limit/rate-limit.module';
import { StaffModule } from './modules/staff/staff.module';
import { AccessModule } from './modules/access/access.module';
import { AuditModule } from './modules/audit/audit.module';
import { ContentModule } from './modules/content/content.module';
import { MediaModule } from './modules/media/media.module';
import { PremiereModule } from './modules/premieres/premiere.module';
import { FreeVideoModule } from './modules/free-videos/free-video.module';
import { StudentModule } from './modules/students/student.module';
import { StorageModule } from './platform/storage/storage.module';

/** Root module for the REST API process (main.api.ts). */
@Module({
  imports: [
    ConfigModule,
    ClockModule,
    LoggingModule,
    MongoModule.forProcess('yoga-api'),
    HttpCoreModule,
    HealthModule,
    IdentityModule,
    RateLimitModule,
    StaffModule,
    AccessModule,
    AuditModule,
    ContentModule,
    StudentModule,
    MediaModule,
    PremiereModule,
    FreeVideoModule,
    StorageModule,
    JobsCoreModule,
  ],
})
export class ApiModule {}
