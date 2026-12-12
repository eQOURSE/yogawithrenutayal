import { Body, Controller, Get, HttpStatus, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import { ApiErrorResponses } from '../../core/errors/error-response';
import { AccessGuard } from '../access/access.guard';
import { RequirePermission, SensitiveStaffAction } from '../access/access.decorators';
import { StaffAuthGuard } from './staff.guard';
import { StaffManagementService } from './staff-management.service';
import type { StaffPrincipal } from './staff.types';

class InviteDto extends createZodDto(
  z.object({
    displayName: z.string().min(1).max(100),
    phoneNumber: z.string().regex(/^\+[1-9]\d{7,14}$/),
    email: z.string().email(),
    roleIds: z.array(z.string()),
  }),
) {}
class StaffUpdateDto extends createZodDto(
  z.object({
    displayName: z.string().min(1).max(100).optional(),
    roleIds: z.array(z.string()).max(20).optional(),
  }),
) {}
class JsonResponseDto extends createZodDto(z.any()) {}

@ApiTags('Admin staff')
@Controller('admin/staff')
@UseGuards(StaffAuthGuard, AccessGuard)
@RequirePermission('staff.manage')
export class StaffManagementController {
  constructor(private readonly service: StaffManagementService) {}

  @Get()
  @ZodResponse({ status: HttpStatus.OK, type: JsonResponseDto })
  @ApiErrorResponses({ status: 403, description: 'Permission denied' })
  list() {
    return this.service.list();
  }

  @Get(':id')
  @ZodResponse({ status: HttpStatus.OK, type: JsonResponseDto })
  @ApiErrorResponses(
    { status: 403, description: 'Permission denied' },
    { status: 404, description: 'Staff not found' },
  )
  detail(@Param('id') id: string) {
    return this.service.detail(id);
  }

  @Post()
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.CREATED, type: JsonResponseDto })
  @ApiErrorResponses(
    { status: 403, description: 'Permission denied' },
    { status: 409, description: 'Staff already exists' },
  )
  invite(@Body() body: InviteDto) {
    return this.service.invite(body);
  }

  @Patch(':id')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: JsonResponseDto })
  @ApiErrorResponses({ status: 403, description: 'Permission denied' })
  update(@Param('id') id: string, @Body() body: StaffUpdateDto, @Req() request: { staff?: StaffPrincipal }) {
    return this.service.update(id, request.staff!, body);
  }

  @Post(':id/disable')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: JsonResponseDto })
  @ApiErrorResponses({ status: 403, description: 'Permission denied' })
  disable(@Param('id') id: string, @Req() request: { staff?: StaffPrincipal }) {
    return this.service.disable(id, request.staff!);
  }

  @Post(':id/enable')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: JsonResponseDto })
  @ApiErrorResponses({ status: 403, description: 'Permission denied' })
  enable(@Param('id') id: string, @Req() request: { staff?: StaffPrincipal }) {
    return this.service.enable(id, request.staff!);
  }
}
/* istanbul ignore file -- HTTP decorators and routing are covered by the access e2e suite. */
