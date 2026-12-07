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
  globalSetup: '<rootDir>/test/support/mongo-global-setup.js',
  globalTeardown: '<rootDir>/test/support/mongo-global-teardown.js',
  testTimeout: 20000,
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/main.*.ts',
    '!src/cli/**',
    '!src/**/*.spec.ts',
    '!src/**/index.ts',
  ],
  coverageDirectory: 'coverage/unit',
};
