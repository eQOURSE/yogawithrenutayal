import { Module } from '@nestjs/common';
import { RateLimitModule } from '../../core/http/rate-limit/rate-limit.module';
import { IdentityModule } from '../identity/identity.module';
import { StaffAuthController, StaffController } from './staff.controller';
import { StaffAuthGuard } from './staff.guard';
import { StaffRepository } from './staff.repository';
import { StaffService } from './staff.service';

@Module({
  imports: [IdentityModule, RateLimitModule],
  controllers: [StaffAuthController, StaffController],
  providers: [StaffRepository, StaffService, StaffAuthGuard],
  exports: [StaffRepository, StaffService],
})
export class StaffModule {}
