import { readFileSync } from 'node:fs';
import path from 'node:path';

describe('Docker build context (foundation)', () => {
  it('excludes environment files, local dependencies and tests', () => {
    const entries = readFileSync(path.resolve(__dirname, '../../.dockerignore'), 'utf8').split(/\r?\n/);
    expect(entries).toEqual(expect.arrayContaining(['.env', '.env.*', 'node_modules', 'test']));
  });
});
