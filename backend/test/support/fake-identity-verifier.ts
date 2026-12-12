import { IdentityVerifier } from '../../src/modules/identity/identity-verifier';
import type { VerifiedIdentity } from '../../src/modules/identity/verified-identity';

export class FakeIdentityVerifier extends IdentityVerifier {
  private readonly tokens = new Map<string, VerifiedIdentity>();
  private failure: Error | undefined;

  register(token: string, identity: VerifiedIdentity): void {
    this.tokens.set(token, identity);
  }

  failWith(error: Error): void {
    this.failure = error;
  }

  verify(idToken: string): Promise<VerifiedIdentity> {
    if (this.failure) throw this.failure;
    const identity = this.tokens.get(idToken);
    if (!identity) throw new Error('Unknown fake token');
    return Promise.resolve(identity);
  }
}
