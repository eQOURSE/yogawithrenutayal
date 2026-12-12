import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiTags, ApiOperation, ApiSecurity } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import { ObjectId } from 'mongodb';
import type { Request, Response } from 'express';
import { ApiErrorResponses } from '../../core/errors/error-response';
import { RateLimit, RateLimitGuard } from '../../core/http/rate-limit/rate-limit';
import { StaffAuthGuard } from './staff.guard';
import { StaffService } from './staff.service';
import type { StaffPrincipal } from './staff.types';
import { StaffSelf, PublicAdminRoute } from '../access/access.decorators';
import { AccessService } from '../access/access.service';
import { AccessGuard } from '../access/access.guard';
import { StaffRepository } from './staff.repository';

const StaffSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  isSuperAdmin: z.boolean(),
  isOwner: z.boolean(),
});
const SignInResponseSchema = z.object({
  staff: StaffSchema,
  csrfToken: z.string(),
  expiresAt: z.iso.datetime(),
});
const MeResponseSchema = z.object({
  staff: StaffSchema,
  csrfToken: z.string(),
  permissions: z.array(z.string()),
  session: z.object({ idleExpiresAt: z.iso.datetime(), absoluteExpiresAt: z.iso.datetime() }),
});
class SignInDto extends createZodDto(z.object({ idToken: z.string().min(1).max(4096) })) {}
class SignInResponseDto extends createZodDto(SignInResponseSchema) {}
class MeResponseDto extends createZodDto(MeResponseSchema) {}

@ApiTags('Staff authentication')
@Controller('admin/auth')
export class StaffAuthController {
  constructor(private readonly service: StaffService) {}

  @Post('sessions')
  @PublicAdminRoute()
  @RateLimit({ name: 'staff-sign-in', limit: 10, windowSeconds: 900 })
  @UseGuards(RateLimitGuard)
  @ZodResponse({ status: HttpStatus.CREATED, type: SignInResponseDto })
  @ApiErrorResponses(
    { status: 403, description: 'Staff access denied or sign-in method not allowed' },
    { status: 401, description: 'Freshness or token failure' },
    { status: 409, description: 'Token replayed' },
    { status: 429, description: 'Rate limited' },
  )
  async signIn(@Body() body: SignInDto, @Res({ passthrough: true }) response: Response) {
    return this.service.signIn(body.idToken, response);
  }

  @Delete('sessions/current')
  @UseGuards(StaffAuthGuard, AccessGuard)
  @StaffSelf()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth('staff-session')
  @ApiSecurity('csrf-token')
  @ApiOperation({ summary: 'Revoke the current staff session' })
  @ApiErrorResponses(
    { status: HttpStatus.UNAUTHORIZED, description: 'Staff session is invalid' },
    { status: HttpStatus.FORBIDDEN, description: 'CSRF token is invalid' },
  )
  async signOut(
    @Req() request: Request & { staff?: StaffPrincipal },
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.service.signOut(request.staff!, response);
  }
}

@ApiTags('Staff')
@Controller('admin')
export class StaffController {
  constructor(
    private readonly service: StaffService,
    private readonly repository: StaffRepository,
    private readonly access: AccessService,
  ) {}

  @Get('me')
  @UseGuards(StaffAuthGuard, AccessGuard)
  @StaffSelf()
  @ZodResponse({ status: HttpStatus.OK, type: MeResponseDto })
  @ApiCookieAuth('staff-session')
  @ApiErrorResponses({ status: HttpStatus.UNAUTHORIZED, description: 'Staff session is invalid' })
  async me(@Req() request: Request & { staff?: StaffPrincipal }) {
    const result = await this.service.me(request.staff!);
    const staff = await this.repository.findById(new ObjectId(request.staff!.staffId));
    return { ...result, permissions: staff ? await this.access.effectivePermissions(staff) : [] };
  }
}
