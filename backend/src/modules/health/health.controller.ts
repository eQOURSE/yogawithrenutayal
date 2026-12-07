import { Controller, Get } from '@nestjs/common';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import { Clock } from '../../core/clock/clock';

const LiveResponseSchema = z.object({
  status: z.literal('ok'),
  serverTime: z.iso.datetime().describe('Server time (UTC, ISO 8601) from the injected clock'),
});
export class LiveResponseDto extends createZodDto(LiveResponseSchema) {}

@Controller('health')
export class HealthController {
  constructor(private readonly clock: Clock) {}

  /** Liveness: the process is up and serving HTTP. No dependency checks. */
  @Get('live')
  @ZodResponse({ type: LiveResponseDto })
  live() {
    return { status: 'ok' as const, serverTime: this.clock.now().toISOString() };
  }
}
