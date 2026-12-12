import { Injectable } from '@nestjs/common';
import { Clock } from '../../core/clock/clock';
import { IdentityVerifier } from './identity-verifier';
import { FreshAuthPolicy } from './fresh-auth.policy';
import { TokenExchangePurpose, TokenReplayGuard } from './token-replay.guard';
import type { VerifiedIdentity } from './verified-identity';
import type { ClientSession } from 'mongodb';

@Injectable()
export class IdentityService {
  constructor(
    private readonly verifier: IdentityVerifier,
    private readonly freshAuth: FreshAuthPolicy,
    private readonly replayGuard: TokenReplayGuard,
    private readonly clock: Clock,
  ) {}

  async verifyForExchange(
    idToken: string,
    purpose: TokenExchangePurpose,
    session?: ClientSession,
  ): Promise<VerifiedIdentity> {
    const identity = await this.verifier.verify(idToken, { checkRevoked: true });
    this.freshAuth.assertFresh(identity, this.clock.now());
    await this.replayGuard.consume(idToken, identity, purpose, session);
    return identity;
  }
}
