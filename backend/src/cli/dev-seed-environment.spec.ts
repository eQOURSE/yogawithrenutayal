import { isDevSeedEnvironment } from './dev-seed-environment';

describe('dev seed environment guard', () => {
  it('allows only dev and test', () => {
    expect(isDevSeedEnvironment('dev')).toBe(true);
    expect(isDevSeedEnvironment('test')).toBe(true);
    expect(isDevSeedEnvironment('staging')).toBe(false);
    expect(isDevSeedEnvironment('prod')).toBe(false);
    expect(isDevSeedEnvironment(undefined)).toBe(false);
  });
});
