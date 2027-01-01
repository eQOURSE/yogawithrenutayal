import { Body, Controller, Get, HttpStatus, Param, Patch, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import { ApiErrorResponses } from '../../core/errors/error-response';
import { RequirePermission, SensitiveStaffAction } from '../access/access.decorators';
import { StaffManagementService } from './staff-management.service';
import type { StaffPrincipal } from './staff.types';

class InviteDto extends createZodDto(
  z.object({
    displayName: z.string().min(1).max(100),
    phoneNumber: z.string().regex(/^\+[1-9]\d{7,14}$/),
    email: z.string().email(),
    roleIds: z.array(z.string().regex(/^[0-9a-fA-F]{24}$/)).max(20),
  }),
) {}
class StaffUpdateDto extends createZodDto(
  z.object({
    displayName: z.string().min(1).max(100).optional(),
    roleIds: z
      .array(z.string().regex(/^[0-9a-fA-F]{24}$/))
      .max(20)
      .optional(),
  }),
) {}
export const StaffListItemSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  status: z.enum(['active', 'disabled']),
  isSuperAdmin: z.boolean(),
  isOwner: z.boolean(),
  roleIds: z.array(z.string()),
  lastSignInAt: z.iso.datetime().optional(),
});
export const StaffListResponseSchema = z.object({
  items: z.array(StaffListItemSchema),
  nextCursor: z.string().optional(),
});
export const StaffDetailSchema = StaffListItemSchema.extend({
  phoneNumber: z.string(),
  email: z.string().email().optional(),
});
export class StaffListResponseDto extends createZodDto(StaffListResponseSchema) {}
export class StaffDetailResponseDto extends createZodDto(StaffDetailSchema) {}

@ApiTags('Admin staff')
@Controller('admin/staff')
@RequirePermission('staff.manage')
export class StaffManagementController {
  constructor(private readonly service: StaffManagementService) {}

  @Get()
  @ZodResponse({ status: HttpStatus.OK, type: StaffListResponseDto })
  @ApiErrorResponses({ status: 403, description: 'Permission denied' })
  list() {
    return this.service.list();
  }

  @Get(':id')
  @ZodResponse({ status: HttpStatus.OK, type: StaffDetailResponseDto })
  @ApiErrorResponses(
    { status: 403, description: 'Permission denied' },
    { status: 404, description: 'Staff not found' },
  )
  detail(@Param('id') id: string) {
    return this.service.detail(id);
  }

  @Post()
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.CREATED, type: StaffDetailResponseDto })
  @ApiErrorResponses(
    { status: 403, description: 'Permission denied' },
    { status: 409, description: 'Staff already exists' },
  )
  invite(@Body() body: InviteDto, @Req() request?: { staff?: StaffPrincipal }) {
    return this.service.invite(body, request?.staff);
  }

  @Patch(':id')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: StaffDetailResponseDto })
  @ApiErrorResponses({ status: 403, description: 'Permission denied' })
  update(@Param('id') id: string, @Body() body: StaffUpdateDto, @Req() request: { staff?: StaffPrincipal }) {
    return this.service.update(id, request.staff!, body);
  }

  @Post(':id/disable')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: StaffDetailResponseDto })
  @ApiErrorResponses({ status: 403, description: 'Permission denied' })
  disable(@Param('id') id: string, @Req() request: { staff?: StaffPrincipal }) {
    return this.service.disable(id, request.staff!);
  }

  @Post(':id/enable')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: StaffDetailResponseDto })
  @ApiErrorResponses({ status: 403, description: 'Permission denied' })
  enable(@Param('id') id: string, @Req() request: { staff?: StaffPrincipal }) {
    return this.service.enable(id, request.staff!);
  }
}
