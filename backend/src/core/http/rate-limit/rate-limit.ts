import { createHash } from 'node:crypto';
import { CanActivate, ExecutionContext, HttpStatus, Injectable, SetMetadata } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { Db } from 'mongodb';
import type { Response } from 'express';
import { Clock } from '../../clock/clock';
import { AppError } from '../../errors/app-error';
import { MONGO_DB } from '../../database/mongo.tokens';
import type { Request } from 'express';

export interface RateLimitOptions {
  name: string;
  limit: number;
  windowSeconds: number;
}
export const RATE_LIMIT = 'rate-limit';
export const RateLimit = (options: RateLimitOptions) => SetMetadata(RATE_LIMIT, options);

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    @Inject(MONGO_DB) private readonly db: Db,
    private readonly clock: Clock,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const options = Reflect.getMetadata(RATE_LIMIT, context.getHandler()) as RateLimitOptions | undefined;
    if (!options) return true;
    const request = context.switchToHttp().getRequest<Request>();
    const ipHash = createHash('sha256')
      .update(request.ip || 'unknown')
      .digest('hex');
    const key = `${options.name}:${ipHash}`;
    const now = this.clock.now();
    const expiresAt = new Date(now.getTime() + options.windowSeconds * 1000);
    const collection = this.db.collection<{
      _id: string;
      count: number;
      windowStartsAt: Date;
      expiresAt: Date;
    }>('rate_limits');
    const result = await collection.findOneAndUpdate(
      { _id: key },
      [
        {
          $set: {
            count: { $cond: [{ $gt: ['$expiresAt', now] }, { $add: ['$count', 1] }, 1] },
            windowStartsAt: { $cond: [{ $gt: ['$expiresAt', now] }, '$windowStartsAt', now] },
            expiresAt: { $cond: [{ $gt: ['$expiresAt', now] }, '$expiresAt', expiresAt] },
          },
        },
      ],
      { upsert: true, returnDocument: 'after' },
    );
    const doc = result;
    if (doc && doc.count > options.limit) {
      const retryAfter = Math.max(1, Math.ceil((doc.expiresAt.getTime() - now.getTime()) / 1000));
      context.switchToHttp().getResponse<Response>().setHeader('Retry-After', retryAfter);
      throw new AppError('RATE_LIMITED', 'Too many requests', HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }
}
