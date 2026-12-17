import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { timingSafeEqual, createHash } from 'node:crypto';
import type { Request } from 'express';
import { Reflector } from '@nestjs/core';
import { AppError } from '../../core/errors/app-error';
import { Clock } from '../../core/clock/clock';
import { resolveAccessDeclaration } from '../access/access.decorators';
import { IdentityVerifier } from '../identity/identity-verifier';
import { StudentRepository } from './student.repository';
import type { StudentPrincipal } from './student.types';

const LAST_SEEN_THROTTLE_MS = 5 * 60 * 1000;

function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function sessionInvalid(): AppError {
  return new AppError('STUDENT_SESSION_INVALID', 'Student session is invalid', HttpStatus.UNAUTHORIZED);
}

@Injectable()
export class StudentAuthGuard implements CanActivate {
  constructor(
    private readonly identity: IdentityVerifier,
    private readonly repository: StudentRepository,
    private readonly clock: Clock,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const declaration = resolveAccessDeclaration(this.reflector, context.getHandler(), context.getClass());
    if (declaration?.type !== 'student') return true;

    const request = context.switchToHttp().getRequest<Request & { student?: StudentPrincipal }>();
    const authorization = request.header('Authorization');
    const match = authorization?.match(/^Bearer ([A-Za-z0-9_-]{20,256})$/);
    if (!match) throw sessionInvalid();
    const rawSessionToken = match[1]!;
    const firebaseToken = request.header('X-Firebase-Token');
    if (!firebaseToken)
      throw new AppError('ID_TOKEN_MISSING', 'Firebase ID token is required', HttpStatus.UNAUTHORIZED);

    let verified;
    try {
      verified = await this.identity.verify(firebaseToken, { checkRevoked: false });
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError('ID_TOKEN_INVALID', 'Firebase ID token is invalid', HttpStatus.UNAUTHORIZED);
    }
    const account = await this.repository.findByFirebaseUid(verified.uid);
    if (!account) throw sessionInvalid();
    const stored = await this.repository.findSession(account._id);
    if (!stored) throw sessionInvalid();
    const supplied = Buffer.from(hashToken(rawSessionToken), 'hex');
    const expected = Buffer.from(stored.tokenHash, 'hex');
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected))
      throw new AppError(
        'SESSION_REPLACED',
        'Student session was replaced on another device',
        HttpStatus.UNAUTHORIZED,
      );
    if (account.status === 'pending_deletion')
      throw new AppError(
        'STUDENT_PENDING_DELETION',
        'Student access is pending deletion',
        HttpStatus.FORBIDDEN,
      );
    if (account.status === 'suspended' || account.status === 'blocked')
      throw new AppError('STUDENT_ACCESS_DENIED', 'Student access is denied', HttpStatus.FORBIDDEN);

    const now = this.clock.now();
    if (now.getTime() - stored.lastSeenAt.getTime() >= LAST_SEEN_THROTTLE_MS) {
      const updated = await this.repository.updateLastSeen(account._id, stored.tokenHash, now);
      if (updated.matchedCount !== 1) throw sessionInvalid();
    }
    request.student = {
      accountId: account._id.toHexString(),
      sessionGeneration: stored.generation,
      firebaseUid: verified.uid,
    };
    return true;
  }
}
