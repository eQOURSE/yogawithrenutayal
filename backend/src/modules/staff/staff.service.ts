import { HttpStatus, Injectable, Inject, Optional } from '@nestjs/common';
import type { Response } from 'express';
import { ObjectId } from 'mongodb';
import { Clock } from '../../core/clock/clock';
import type { AppConfig } from '../../core/config/config.schema';
import { APP_CONFIG } from '../../core/config/config.tokens';
import { AppError } from '../../core/errors/app-error';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { IdentityService } from '../identity/identity.service';
import { AuditService } from '../audit/audit.service';
import { createCsrfToken, createStaffSessionToken, hashStaffSessionToken } from './staff.crypto';
import { StaffRepository } from './staff.repository';
import { STAFF_ABSOLUTE_MS, STAFF_IDLE_MS, STAFF_SESSION_COOKIE } from './staff.types';
import type { StaffAccount, StaffPrincipal, StaffSession } from './staff.types';

export interface StaffSummary {
  id: string;
  displayName: string;
  isSuperAdmin: boolean;
  isOwner: boolean;
}

@Injectable()
export class StaffService {
  constructor(
    private readonly repository: StaffRepository,
    private readonly identity: IdentityService,
    private readonly transaction: TransactionRunner,
    private readonly clock: Clock,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async signIn(idToken: string, response: Response) {
    const auditEnabled = this.audit ? await this.audit.isAvailable() : false;
    const result = await this.transaction.run(async (session) => {
      const identity = await this.identity.verifyForExchange(idToken, 'staff-session', session);
      if (identity.signInProvider !== 'phone' && identity.signInProvider !== 'password') {
        throw new AppError(
          'STAFF_SIGN_IN_METHOD_NOT_ALLOWED',
          'Staff sign-in method is not allowed',
          HttpStatus.FORBIDDEN,
        );
      }
      if (identity.signInProvider === 'password' && !identity.emailVerified) {
        throw new AppError('STAFF_EMAIL_NOT_VERIFIED', 'Staff email is not verified', HttpStatus.FORBIDDEN);
      }
      const staff = await this.repository.findByFirebaseUid(identity.uid, session);
      if (!staff || staff.status !== 'active')
        throw new AppError('STAFF_ACCESS_DENIED', 'Staff access denied', HttpStatus.FORBIDDEN);
      const now = this.clock.now();
      const rawToken = createStaffSessionToken();
      const sessionId = hashStaffSessionToken(rawToken);
      const absoluteExpiresAt = new Date(now.getTime() + STAFF_ABSOLUTE_MS);
      const staffSession: StaffSession = {
        _id: sessionId,
        staffId: staff._id,
        createdAt: now,
        lastSeenAt: now,
        idleExpiresAt: new Date(Math.min(now.getTime() + STAFF_IDLE_MS, absoluteExpiresAt.getTime())),
        absoluteExpiresAt,
      };
      await this.repository.insertSession(staffSession, session);
      await this.repository.updateLastSignIn(staff._id, now, session);
      if (auditEnabled)
        await this.audit!.record(
          {
            action: 'staff.sign_in',
            actor: { type: 'staff', staffId: staff._id },
            target: { type: 'staff', id: staff._id.toHexString() },
            metadata: { provider: identity.signInProvider },
          },
          session,
        );
      return {
        rawToken,
        absoluteExpiresAt,
        staff: this.summary(staff),
        csrfToken: createCsrfToken(this.config.STAFF_CSRF_SECRET, sessionId),
        expiresAt: absoluteExpiresAt.toISOString(),
      };
    });
    this.setCookie(response, result.rawToken, result.absoluteExpiresAt, false);
    return { staff: result.staff, csrfToken: result.csrfToken, expiresAt: result.expiresAt };
  }

  async me(principal: StaffPrincipal) {
    const staff = await this.repository.findById(new ObjectId(principal.staffId));
    const session = await this.repository.findSession(principal.sessionId);
    if (!staff || !session)
      throw new AppError('STAFF_SESSION_INVALID', 'Staff session is invalid', HttpStatus.UNAUTHORIZED);
    return {
      staff: this.summary(staff),
      csrfToken: createCsrfToken(this.config.STAFF_CSRF_SECRET, principal.sessionId),
      session: {
        idleExpiresAt: session.idleExpiresAt.toISOString(),
        absoluteExpiresAt: session.absoluteExpiresAt.toISOString(),
      },
    };
  }

  async signOut(principal: StaffPrincipal, response: Response) {
    const auditEnabled = this.audit ? await this.audit.isAvailable() : false;
    await this.transaction.run(async (session) => {
      await this.repository.updateSession(principal.sessionId, { revokedAt: this.clock.now() }, session);
      if (auditEnabled) {
        const staff = await this.repository.findById(new ObjectId(principal.staffId), session);
        if (staff)
          await this.audit!.record(
            {
              action: 'staff.sign_out',
              actor: { type: 'staff', staffId: staff._id },
              target: { type: 'staff', id: staff._id.toHexString() },
              metadata: {},
            },
            session,
          );
      }
    });
    this.setCookie(response, '', new Date(0), true);
  }

  private summary(staff: StaffAccount): StaffSummary {
    return {
      id: staff._id.toHexString(),
      displayName: staff.displayName,
      isSuperAdmin: staff.isSuperAdmin,
      isOwner: staff.isOwner,
    };
  }

  private setCookie(response: Response, value: string, expiresAt: Date, clear: boolean) {
    response.cookie(STAFF_SESSION_COOKIE, value, {
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/',
      maxAge: clear ? 0 : Math.max(0, expiresAt.getTime() - this.clock.now().getTime()),
    });
  }
}
