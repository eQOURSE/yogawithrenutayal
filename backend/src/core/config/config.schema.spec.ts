import { Test } from '@nestjs/testing';
import { ConfigModule } from './config.module';
import { ConfigValidationError, loadConfig } from './config.schema';

const validDev = {
  APP_ENV: 'dev',
  MONGODB_URI: 'mongodb://localhost:27017/?replicaSet=rs0',
  MONGODB_DB: 'yoga_dev',
};

describe('config (foundation)', () => {
  it('parses a minimal dev environment and applies defaults', () => {
    const config = loadConfig(validDev);
    expect(config).toMatchObject({ APP_ENV: 'dev', PORT: 3000, LOG_LEVEL: 'info', TRUST_PROXY_HOPS: 0 });
    expect(config.ADMIN_ORIGINS).toEqual([]);
  });

  it('splits ADMIN_ORIGINS into a list', () => {
    const config = loadConfig({
      ...validDev,
      ADMIN_ORIGINS: 'http://localhost:5173, https://admin.dev.example',
    });
    expect(config.ADMIN_ORIGINS).toEqual(['http://localhost:5173', 'https://admin.dev.example']);
  });

  it('fails fast when a required secret is missing', () => {
    const { MONGODB_URI: _omit, ...env } = validDev;
    expect(() => loadConfig(env)).toThrow(ConfigValidationError);
    expect(() => loadConfig(env)).toThrow(/MONGODB_URI/);
  });

  it('never echoes supplied values in the error', () => {
    const secret = 'mongodb+srv://user:SuperSecretPassword@cluster.example';
    try {
      loadConfig({ ...validDev, MONGODB_URI: secret, PORT: 'not-a-port-secret' });
      throw new Error('expected loadConfig to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigValidationError);
      const message = (error as Error).message;
      expect(message).toMatch(/PORT/);
      expect(message).not.toContain('SuperSecretPassword');
      expect(message).not.toContain('not-a-port-secret');
    }
  });

  it('rejects an unknown APP_ENV', () => {
    expect(() => loadConfig({ ...validDev, APP_ENV: 'qa' })).toThrow(/APP_ENV/);
  });

  it.each(['staging', 'prod'])('requires https admin origins in %s', (appEnv) => {
    expect(() => loadConfig({ ...validDev, APP_ENV: appEnv })).toThrow(/ADMIN_ORIGINS/);
    expect(() => loadConfig({ ...validDev, APP_ENV: appEnv, ADMIN_ORIGINS: 'http://admin.example' })).toThrow(
      /ADMIN_ORIGINS/,
    );
    expect(
      loadConfig({ ...validDev, APP_ENV: appEnv, ADMIN_ORIGINS: 'https://admin.example' }).ADMIN_ORIGINS,
    ).toEqual(['https://admin.example']);
  });

  describe('ConfigModule', () => {
    const saved = { ...process.env };
    afterEach(() => {
      process.env = { ...saved };
    });

    it('fails module boot when process.env lacks a required secret', async () => {
      process.env = { APP_ENV: 'dev', MONGODB_DB: 'yoga_dev' };
      await expect(Test.createTestingModule({ imports: [ConfigModule] }).compile()).rejects.toThrow(
        ConfigValidationError,
      );
    });
  });
});
