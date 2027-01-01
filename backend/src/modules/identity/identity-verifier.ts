import type { VerifiedIdentity } from './verified-identity';

export abstract class IdentityVerifier {
  abstract verify(idToken: string, options?: { checkRevoked?: boolean }): Promise<VerifiedIdentity>;
}
