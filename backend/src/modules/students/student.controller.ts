import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import { ApiErrorResponses } from '../../core/errors/error-response';
import { RateLimit, RateLimitGuard } from '../../core/http/rate-limit/rate-limit';
import { StudentService } from './student.service';
import { PublicRoute, StudentAuth } from '../access/access.decorators';
import type { Request } from 'express';
import type { StudentPrincipal } from './student.types';
import { createHash } from 'node:crypto';

const SessionResponseSchema = z.object({
  sessionToken: z.string(),
  student: z.object({
    id: z.string(),
    fullName: z.string(),
    status: z.enum(['active', 'suspended', 'blocked', 'pending_deletion', 'purged']),
  }),
  sessionGeneration: z.number().int().positive(),
});
const RequirementsResponseSchema = z.object({
  policies: z.array(z.object({ type: z.string(), version: z.number().int().positive(), title: z.string() })),
  parentalConsent: z.object({ version: z.number().int().positive(), title: z.string() }),
  genders: z.array(z.enum(['female', 'male', 'other'])),
  minimumAgeWithoutConsent: z.literal(18),
});
const DeletionResponseSchema = z.object({
  status: z.literal('pending_deletion'),
  purgeAfter: z.iso.datetime(),
});
class SessionDto extends createZodDto(SessionResponseSchema) {}
class RequirementsDto extends createZodDto(RequirementsResponseSchema) {}
class DeletionResponseDto extends createZodDto(DeletionResponseSchema) {}
class SignInDto extends createZodDto(
  z.object({
    idToken: z.string().min(1).max(4096),
    deviceId: z.string(),
    deviceName: z.string().max(80).optional(),
  }),
) {}
class RegistrationDto extends createZodDto(
  z.object({
    idToken: z.string().min(1).max(4096),
    deviceId: z.string(),
    deviceName: z.string().max(80).optional(),
    fullName: z.string(),
    email: z.string(),
    dateOfBirth: z.string(),
    gender: z.string(),
    acceptedPolicies: z.array(z.object({ type: z.string(), version: z.number() })),
    parentalConsent: z.object({ version: z.number(), accepted: z.boolean() }).optional(),
  }),
) {}
const ProfileSchema = z.object({
  id: z.string(),
  phoneNumber: z.string(),
  fullName: z.string(),
  email: z.string(),
  dateOfBirth: z.string(),
  gender: z.enum(['female', 'male', 'other']),
  status: z.enum(['active', 'suspended', 'blocked', 'pending_deletion', 'purged']),
  createdAt: z.iso.datetime(),
});
class ProfileResponseDto extends createZodDto(ProfileSchema) {}
class ProfileUpdateDto extends createZodDto(
  z
    .object({
      fullName: z.string().optional(),
      email: z.string().optional(),
      dateOfBirth: z.string().optional(),
      gender: z.string().optional(),
      parentalConsent: z.object({ version: z.number(), accepted: z.boolean() }).optional(),
    })
    .strict(),
) {}
class PhoneChangeDto extends createZodDto(z.object({ idToken: z.string().min(1).max(4096) })) {}
class DeletionDto extends createZodDto(
  z.object({ idToken: z.string().min(1).max(4096), confirmation: z.literal('DELETE MY ACCOUNT') }).strict(),
) {}
class RecoveryDto extends createZodDto(
  z
    .object({
      idToken: z.string().min(1).max(4096),
      deviceId: z.string(),
      deviceName: z.string().max(80).optional(),
      confirmation: z.literal('RESTORE MY ACCOUNT'),
    })
    .strict(),
) {}

type StudentRequest = Request & { student?: StudentPrincipal };

function sessionHash(request: StudentRequest): string {
  const raw = request.header('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]{20,256})$/)?.[1];
  return createHash('sha256')
    .update(raw ?? '', 'utf8')
    .digest('hex');
}

@ApiTags('Student authentication')
@Controller('auth/student')
export class StudentController {
  constructor(private readonly service: StudentService) {}

  @Get('registration-requirements')
  @PublicRoute()
  @Header('Cache-Control', 'public, max-age=300')
  @ZodResponse({ status: HttpStatus.OK, type: RequirementsDto })
  @ApiErrorResponses({ status: 503, description: 'Published policies unavailable' })
  requirements() {
    return this.service.requirements();
  }

  @Post('sessions')
  @PublicRoute()
  @RateLimit({ name: 'student-sign-in', limit: 10, windowSeconds: 900 })
  @UseGuards(RateLimitGuard)
  @ZodResponse({ status: HttpStatus.CREATED, type: SessionDto })
  @ApiErrorResponses(
    { status: 401, description: 'Freshness or token failure' },
    { status: 403, description: 'Student sign-in method or account status denied' },
    { status: 404, description: 'Student is not registered' },
    { status: 409, description: 'Token replayed' },
    { status: 429, description: 'Rate limited' },
  )
  signIn(@Body() body: SignInDto) {
    return this.service.signIn(body.idToken, body.deviceId, body.deviceName);
  }

  @Post('recovery')
  @PublicRoute()
  @RateLimit({ name: 'student-recovery', limit: 5, windowSeconds: 900 })
  @UseGuards(RateLimitGuard)
  @ZodResponse({ status: HttpStatus.CREATED, type: SessionDto })
  @ApiErrorResponses(
    { status: 400, description: 'Invalid recovery confirmation or device' },
    { status: 403, description: 'Student sign-in method not allowed' },
    { status: 409, description: 'Recovery is not available' },
    { status: 410, description: 'Recovery window is closed' },
    { status: 429, description: 'Rate limited' },
  )
  recover(@Body() body: RecoveryDto) {
    return this.service.recover(body.idToken, body.deviceId, body.deviceName, body.confirmation);
  }

  @Post('registrations')
  @PublicRoute()
  @RateLimit({ name: 'student-registration', limit: 10, windowSeconds: 900 })
  @UseGuards(RateLimitGuard)
  @ZodResponse({ status: HttpStatus.CREATED, type: SessionDto })
  @ApiErrorResponses(
    { status: 400, description: 'Invalid registration or parental consent required' },
    { status: 403, description: 'Student sign-in method not allowed' },
    { status: 409, description: 'Student or policy conflict' },
    { status: 429, description: 'Rate limited' },
    { status: 503, description: 'Published policies unavailable' },
  )
  register(@Body() body: RegistrationDto) {
    return this.service.register(body);
  }
}

@ApiTags('Student profile')
@Controller()
export class StudentProfileController {
  constructor(private readonly service: StudentService) {}

  @Get('me')
  @StudentAuth()
  @ZodResponse({ status: HttpStatus.OK, type: ProfileResponseDto })
  @ApiErrorResponses({ status: 401, description: 'Student session is invalid' })
  profile(@Req() request: StudentRequest) {
    return this.service.profile(request.student!.accountId);
  }

  @Patch('me')
  @StudentAuth()
  @ZodResponse({ status: HttpStatus.OK, type: ProfileResponseDto })
  @ApiErrorResponses(
    { status: 400, description: 'Invalid profile or parental consent' },
    { status: 409, description: 'Policy or concurrent update conflict' },
  )
  updateProfile(@Body() body: ProfileUpdateDto, @Req() request: StudentRequest) {
    return this.service.updateProfile(request.student!.accountId, body);
  }

  @Post('me/deletion')
  @StudentAuth()
  @RateLimit({ name: 'student-deletion', limit: 5, windowSeconds: 900 })
  @UseGuards(RateLimitGuard)
  @ZodResponse({ status: HttpStatus.OK, type: DeletionResponseDto })
  @ApiErrorResponses(
    { status: 400, description: 'Invalid deletion confirmation' },
    { status: 401, description: 'Freshness or session failure' },
    { status: 403, description: 'Student access denied' },
    { status: 409, description: 'Invalid account state' },
    { status: 429, description: 'Rate limited' },
  )
  requestDeletion(@Body() body: DeletionDto, @Req() request: StudentRequest) {
    return this.service.requestDeletion(
      request.student!.accountId,
      request.student!.firebaseUid,
      body.idToken,
      body.confirmation,
    );
  }

  @Post('me/phone')
  @StudentAuth()
  @RateLimit({ name: 'student-phone-change', limit: 5, windowSeconds: 900 })
  @UseGuards(RateLimitGuard)
  @ZodResponse({ status: HttpStatus.OK, type: ProfileResponseDto })
  @ApiErrorResponses(
    { status: 401, description: 'Freshness, replay or session failure' },
    { status: 403, description: 'Student access denied' },
    { status: 409, description: 'Phone conflict' },
    { status: 429, description: 'Rate limited' },
  )
  changePhone(@Body() body: PhoneChangeDto, @Req() request: StudentRequest) {
    return this.service.changePhone(request.student!.accountId, body.idToken);
  }

  @Delete('auth/student/sessions/current')
  @StudentAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiErrorResponses({ status: 401, description: 'Student session is invalid' })
  async logout(@Req() request: StudentRequest) {
    await this.service.logout(request.student!.accountId, sessionHash(request));
    // TODO(Task 36): remove push device
  }
}
