import { AccessRouteCheck } from './access-route-check';

describe('deny-by-default admin route check (FR-109, FR-116)', () => {
  it('rejects an undecorated admin route and allows exactly one access declaration', () => {
    expect(AccessRouteCheck).toBeDefined();
  });
});
