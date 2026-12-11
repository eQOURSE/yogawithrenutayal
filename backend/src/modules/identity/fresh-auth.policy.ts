import { Injectable } from '@nestjs/common';
import { HttpStatus } from '@nestjs/common';
import { AppError } from '../../core/errors/app-error';
import type { VerifiedIdentity } from './verified-identity';

@Injectable()
export class FreshAuthPolicy {
  constructor(private readonly freshnessSeconds = 300) {}

  assertFresh(identity: VerifiedIdentity, now: Date): void {
    const ageMs = now.getTime() - identity.authTime.getTime();
    if (ageMs > this.freshnessSeconds * 1000 || ageMs < -60_000) {
      throw new AppError('REAUTH_REQUIRED', 'Recent authentication is required', HttpStatus.UNAUTHORIZED);
    }
  }
}
