import { Body, Controller, Get, Header, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import { ApiErrorResponses } from '../../core/errors/error-response';
import { RateLimit, RateLimitGuard } from '../../core/http/rate-limit/rate-limit';
import { StudentService } from './student.service';

const SessionResponseSchema = z.object({
  sessionToken: z.string(),
  student: z.object({
    id: z.string(),
    fullName: z.string(),
    status: z.enum(['active', 'suspended', 'blocked', 'pending_deletion']),
  }),
  sessionGeneration: z.number().int().positive(),
});
const RequirementsResponseSchema = z.object({
  policies: z.array(z.object({ type: z.string(), version: z.number().int().positive(), title: z.string() })),
  parentalConsent: z.object({ version: z.number().int().positive(), title: z.string() }),
  genders: z.array(z.enum(['female', 'male', 'other'])),
  minimumAgeWithoutConsent: z.literal(18),
});
class SessionDto extends createZodDto(SessionResponseSchema) {}
class RequirementsDto extends createZodDto(RequirementsResponseSchema) {}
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

@ApiTags('Student authentication')
@Controller('auth/student')
export class StudentController {
  constructor(private readonly service: StudentService) {}

  @Get('registration-requirements')
  @Header('Cache-Control', 'public, max-age=300')
  @ZodResponse({ status: HttpStatus.OK, type: RequirementsDto })
  @ApiErrorResponses({ status: 503, description: 'Published policies unavailable' })
  requirements() {
    return this.service.requirements();
  }

  @Post('sessions')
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

  @Post('registrations')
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
