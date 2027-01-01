import { readFileSync } from 'node:fs';
import path from 'node:path';

describe('MongoDB version pin (Task 6a)', () => {
  it('pins mongodb-memory-server to the Atlas MongoDB version', () => {
    const packageJson = JSON.parse(readFileSync(path.resolve(__dirname, '../../package.json'), 'utf8')) as {
      config?: { mongodbMemoryServer?: { version?: string } };
    };

    expect(packageJson.config?.mongodbMemoryServer?.version).toBe('8.0.40');
    expect(packageJson.config?.mongodbMemoryServer?.version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
