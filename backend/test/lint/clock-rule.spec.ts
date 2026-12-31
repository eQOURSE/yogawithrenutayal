import { spawnSync } from 'node:child_process';
import path from 'node:path';

// AGENTS.md §4: business logic must not read the wall clock directly.
// ESLint runs in a child process because its flat config is an ES module.
const root = path.resolve(__dirname, '../..');
const eslintBin = path.join(root, 'node_modules', 'eslint', 'bin', 'eslint.js');

function eslint(args: string[]): { status: number | null; stdout: string } {
  const result = spawnSync(process.execPath, [eslintBin, ...args], { cwd: root, encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout };
}

interface LintMessage {
  ruleId: string | null;
  line: number;
}

describe('clock lint rule', () => {
  it('reports Date.now() and new Date() outside src/core/clock, but allows new Date(value)', () => {
    const { stdout } = eslint([
      '--no-ignore',
      '--format',
      'json',
      'test/fixtures/lint/clock-violation.fixture.ts',
    ]);
    const [file] = JSON.parse(stdout) as Array<{ messages: LintMessage[] }>;
    const clockHits = file!.messages.filter((m) => m.ruleId === 'no-restricted-syntax').map((m) => m.line);
    expect(clockHits).toEqual([4, 5]);
  }, 180_000); // Runs ESLint over the whole codebase; slow under coverage instrumentation.

  it('is disabled inside src/core/clock', () => {
    const { stdout } = eslint(['--print-config', 'src/core/clock/system-clock.ts']);
    const config = JSON.parse(stdout) as { rules: Record<string, unknown[]> };
    expect(config.rules['no-restricted-syntax']?.[0]).toBe(0);
  }, 180_000); // Runs ESLint over the whole codebase; slow under coverage instrumentation.
});
