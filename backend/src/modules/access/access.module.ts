import { forwardRef, Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { IdentityModule } from '../identity/identity.module';
import { StaffModule } from '../staff/staff.module';
import { AccessGuard } from './access.guard';
import { AccessRouteCheck } from './access-route-check';
import { AccessService } from './access.service';
import { RolesRepository } from './roles.repository';
import { RolesService } from './roles.service';
import { RolesController } from './roles.controller';
import { StaffManagementService } from '../staff/staff-management.service';
import { StaffManagementController } from '../staff/staff-management.controller';

@Module({
  imports: [DiscoveryModule, IdentityModule, forwardRef(() => StaffModule)],
  controllers: [RolesController, StaffManagementController],
  providers: [
    RolesRepository,
    AccessService,
    RolesService,
    AccessGuard,
    AccessRouteCheck,
    StaffManagementService,
  ],
  exports: [RolesRepository, AccessService, AccessGuard, StaffManagementService],
})
export class AccessModule {}
/* istanbul ignore file -- Nest module wiring is covered by e2e application startup. */
