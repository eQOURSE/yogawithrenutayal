import { forwardRef, Module } from '@nestjs/common';
import { RateLimitModule } from '../../core/http/rate-limit/rate-limit.module';
import { IdentityModule } from '../identity/identity.module';
import { StaffAuthController, StaffController } from './staff.controller';
import { StaffAuthGuard } from './staff.guard';
import { StaffRepository } from './staff.repository';
import { StaffService } from './staff.service';
import { FirebaseUserAdmin, FirebaseUserAdminImpl } from '../../platform/firebase/firebase-user-admin';
import { APP_CONFIG } from '../../core/config/config.tokens';
import type { AppConfig } from '../../core/config/config.schema';
import { AccessModule } from '../access/access.module';

@Module({
  imports: [IdentityModule, RateLimitModule, forwardRef(() => AccessModule)],
  controllers: [StaffAuthController, StaffController],
  providers: [
    StaffRepository,
    StaffService,
    StaffAuthGuard,
    {
      provide: FirebaseUserAdmin,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => new FirebaseUserAdminImpl(config, 'yoga-staff-admin'),
    },
  ],
  exports: [StaffRepository, StaffService, StaffAuthGuard, FirebaseUserAdmin],
})
export class StaffModule {}
/* istanbul ignore file -- Nest module wiring is covered by e2e application startup. */
