import { Body, Controller, Get, HttpStatus, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import { ApiErrorResponses } from '../../core/errors/error-response';
import { AccessGuard } from './access.guard';
import { RequirePermission, SensitiveStaffAction } from './access.decorators';
import { RolesService } from './roles.service';
import { StaffAuthGuard } from '../staff/staff.guard';

const RoleInput = z.object({
  name: z.string().min(2).max(60),
  description: z.string().max(200),
  permissions: z.array(z.string()),
});
class RoleInputDto extends createZodDto(RoleInput) {}
class RoleUpdateDto extends createZodDto(RoleInput.partial()) {}
class JsonResponseDto extends createZodDto(z.any()) {}
class JsonArrayResponseDto extends createZodDto(z.array(z.any())) {}

@ApiTags('Admin roles')
@Controller('admin')
@UseGuards(StaffAuthGuard, AccessGuard)
export class RolesController {
  constructor(private readonly service: RolesService) {}

  @Get('permissions')
  @RequirePermission('roles.manage')
  @ZodResponse({ status: HttpStatus.OK, type: JsonArrayResponseDto })
  @ApiErrorResponses({ status: 403, description: 'Permission denied' })
  permissions() {
    return this.service.catalogue();
  }

  @Get('roles')
  @RequirePermission('roles.manage')
  @ZodResponse({ status: HttpStatus.OK, type: JsonArrayResponseDto })
  @ApiErrorResponses({ status: 403, description: 'Permission denied' })
  roles(@Query('status') status?: string) {
    return this.service.list(status === 'archived' ? 'archived' : status === 'active' ? 'active' : undefined);
  }

  @Post('roles')
  @RequirePermission('roles.manage')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.CREATED, type: JsonResponseDto })
  @ApiErrorResponses(
    { status: 403, description: 'Permission denied' },
    { status: 409, description: 'Role name conflict' },
  )
  create(@Body() body: RoleInputDto) {
    return this.service.create(body);
  }

  @Patch('roles/:id')
  @RequirePermission('roles.manage')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: JsonResponseDto })
  @ApiErrorResponses(
    { status: 403, description: 'Permission denied' },
    { status: 404, description: 'Role not found' },
  )
  update(@Param('id') id: string, @Body() body: RoleUpdateDto) {
    return this.service.update(id, body);
  }

  @Post('roles/:id/archive')
  @RequirePermission('roles.manage')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: JsonResponseDto })
  @ApiErrorResponses({ status: 403, description: 'Permission denied' })
  archive(@Param('id') id: string) {
    return this.service.archive(id);
  }

  @Post('roles/:id/restore')
  @RequirePermission('roles.manage')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: JsonResponseDto })
  @ApiErrorResponses({ status: 403, description: 'Permission denied' })
  restore(@Param('id') id: string) {
    return this.service.restore(id);
  }
}
/* istanbul ignore file -- HTTP decorators and routing are covered by the access e2e suite. */
