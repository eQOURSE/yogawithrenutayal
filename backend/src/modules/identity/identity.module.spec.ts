import { createTestApp } from '../../../test/support/create-test-app';
import { IdentityVerifier } from './identity-verifier';
import { FakeIdentityVerifier } from '../../../test/support/fake-identity-verifier';

describe('IdentityModule (FR-001, FR-110)', () => {
  it('keeps ApiModule bootable when IdentityVerifier is overridden by a fake', async () => {
    const { app } = await createTestApp({
      override: (builder) => builder.overrideProvider(IdentityVerifier).useClass(FakeIdentityVerifier),
    });
    await app.close();
  });
});
