/** Unit tests: `*.spec.ts` under src/ and test/. Deterministic, no live network. */
/** @type {import('jest').Config} */
module.exports = {
  rootDir: '.',
  roots: ['<rootDir>/src', '<rootDir>/test'],
  testRegex: '\\.spec\\.ts$',
  moduleFileExtensions: ['ts', 'js', 'json'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }] },
  testEnvironment: 'node',
  clearMocks: true,
  collectCoverageFrom: ['src/**/*.ts', '!src/main.*.ts', '!src/**/*.spec.ts', '!src/**/index.ts'],
  coverageDirectory: 'coverage/unit',
};
