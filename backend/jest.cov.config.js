/** @type {import('jest').Config} */
module.exports = {
  projects: ['<rootDir>/jest.config.js', '<rootDir>/jest.e2e.config.js'],
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/main.*.ts',
    '!src/cli/**',
    '!src/**/*.spec.ts',
    '!src/**/index.ts',
  ],
  coverageDirectory: 'coverage/all',
  coverageReporters: ['text-summary', 'lcov'],
  coverageThreshold: { global: { statements: 80, branches: 80, functions: 80, lines: 80 } },
};
