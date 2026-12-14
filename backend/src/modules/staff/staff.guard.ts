import { CanActivate, ExecutionContext, HttpStatus, Injectable, Inject } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { AppError } from '../../core/errors/app-error';
import { Clock } from '../../core/clock/clock';
import { APP_CONFIG } from '../../core/config/config.tokens';
import type { AppConfig } from '../../core/config/config.schema';
import { createCsrfToken, hashStaffSessionToken, safeEqualText } from './staff.crypto';
import { StaffRepository } from './staff.repository';
import { STAFF_IDLE_MS, STAFF_SESSION_COOKIE, STAFF_SLIDE_THROTTLE_MS } from './staff.types';
import type { StaffPrincipal } from './staff.types';
import { ACCESS_METADATA, type AccessDeclaration } from '../access/access.decorators';
import { isAdminRoute } from '../access/admin-route';

export const STAFF_PRINCIPAL = Symbol('staff-principal');

@Injectable()
export class StaffAuthGuard implements CanActivate {
  constructor(
    private readonly repository: StaffRepository,
    private readonly clock: Clock,
    private readonly reflector: Reflector,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { staff?: StaffPrincipal }>();
    if (!isAdminRoute(context)) return true;
    const declaration = this.reflector.getAllAndOverride<AccessDeclaration>(ACCESS_METADATA, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (declaration?.type === 'public') return true;
    const response = context.switchToHttp().getResponse<Response>();
    const cookieValue: unknown = (request as unknown as { cookies?: Record<string, unknown> }).cookies?.[
      STAFF_SESSION_COOKIE
    ];
    const raw = typeof cookieValue === 'string' ? cookieValue : undefined;
    if (!raw || typeof raw !== 'string')
      throw new AppError('STAFF_SESSION_INVALID', 'Staff session is invalid', HttpStatus.UNAUTHORIZED);
    const sessionId = hashStaffSessionToken(raw);
    const session = await this.repository.findSession(sessionId);
    const now = this.clock.now();
    if (!session || session.revokedAt || now >= session.idleExpiresAt || now >= session.absoluteExpiresAt) {
      throw new AppError('STAFF_SESSION_INVALID', 'Staff session is invalid', HttpStatus.UNAUTHORIZED);
    }
    const staff = await this.repository.findById(session.staffId);
    if (!staff || staff.status !== 'active')
      throw new AppError('STAFF_SESSION_INVALID', 'Staff session is invalid', HttpStatus.UNAUTHORIZED);
    if (now.getTime() - session.lastSeenAt.getTime() > STAFF_SLIDE_THROTTLE_MS) {
      const idleExpiresAt = new Date(
        Math.min(now.getTime() + STAFF_IDLE_MS, session.absoluteExpiresAt.getTime()),
      );
      await this.repository.updateSession(sessionId, { lastSeenAt: now, idleExpiresAt });
      session.lastSeenAt = now;
      session.idleExpiresAt = idleExpiresAt;
    }
    request.staff = {
      staffId: staff._id.toHexString(),
      sessionId,
      isSuperAdmin: staff.isSuperAdmin,
      isOwner: staff.isOwner,
    };
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) {
      const supplied = request.header('X-CSRF-Token');
      const expected = createCsrfToken(this.config.STAFF_CSRF_SECRET, sessionId);
      const origin = request.header('Origin');
      if (
        !supplied ||
        !safeEqualText(expected, supplied) ||
        (origin !== undefined && !this.config.ADMIN_ORIGINS.includes(origin))
      ) {
        throw new AppError('CSRF_INVALID', 'CSRF token is invalid', HttpStatus.FORBIDDEN);
      }
    }
    response.locals.staffSession = session;
    return true;
  }
}
