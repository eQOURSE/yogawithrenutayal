import { Controller, Get, HttpStatus, Inject } from '@nestjs/common';
import { Db } from 'mongodb';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { ApiErrorResponses } from '../../core/errors/error-response';
import { z } from 'zod';
import { Clock } from '../../core/clock/clock';
import { MONGO_DB } from '../../core/database/mongo.tokens';
import { AppError } from '../../core/errors/app-error';
import { PublicRoute } from '../access/access.decorators';

const LiveResponseSchema = z.object({
  status: z.literal('ok'),
  serverTime: z.iso.datetime().describe('Server time (UTC, ISO 8601) from the injected clock'),
});
export class LiveResponseDto extends createZodDto(LiveResponseSchema) {}

const ReadyResponseSchema = z.object({
  status: z.literal('ok'),
  checks: z.object({ mongo: z.literal('up') }),
});
export class ReadyResponseDto extends createZodDto(ReadyResponseSchema) {}

const PING_TIMEOUT_MS = 3000;

@Controller('health')
export class HealthController {
  constructor(
    private readonly clock: Clock,
    @Inject(MONGO_DB) private readonly db: Db,
  ) {}

  /** Liveness: the process is up and serving HTTP. No dependency checks. */
  @Get('live')
  @PublicRoute()
  @ZodResponse({ status: HttpStatus.OK, type: LiveResponseDto })
  live() {
    return { status: 'ok' as const, serverTime: this.clock.now().toISOString() };
  }

  /** Readiness: dependencies needed to serve traffic answer. Used by deploy health checks. */
  @Get('ready')
  @PublicRoute()
  @ZodResponse({ status: HttpStatus.OK, type: ReadyResponseDto })
  @ApiErrorResponses({
    status: HttpStatus.SERVICE_UNAVAILABLE,
    description: 'A dependency is down (code NOT_READY)',
  })
  async ready() {
    if (!(await this.pingMongo())) {
      throw new AppError('NOT_READY', 'Service not ready', HttpStatus.SERVICE_UNAVAILABLE, { mongo: 'down' });
    }
    return { status: 'ok' as const, checks: { mongo: 'up' as const } };
  }

  private async pingMongo(): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<false>((resolve) => {
      timer = setTimeout(() => resolve(false), PING_TIMEOUT_MS);
    });
    const ping = this.db.command({ ping: 1 }).then(
      () => true,
      () => false,
    );
    try {
      return await Promise.race([ping, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }
}
