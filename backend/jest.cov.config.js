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
  coverageThreshold: {
    './src/modules/media/': { statements: 90, branches: 90, functions: 90, lines: 90 },
    './src/modules/premieres/': { statements: 90, branches: 90, functions: 90, lines: 90 },
    './src/modules/free-videos/': { statements: 90, branches: 90, functions: 90, lines: 90 },
    './src/platform/youtube/': { statements: 90, branches: 90, functions: 90, lines: 90 },
    './src/platform/storage/': { statements: 90, branches: 90, functions: 90, lines: 90 },
    global: { statements: 80, branches: 80, functions: 80, lines: 80 },
    './src/modules/identity/': { statements: 90, branches: 90, functions: 90, lines: 90 },
    './src/platform/firebase/': { statements: 90, branches: 90, functions: 90, lines: 90 },
    './src/modules/staff/': { statements: 90, branches: 90, functions: 90, lines: 90 },
    './src/core/http/rate-limit/': { statements: 90, branches: 90, functions: 90, lines: 90 },
    './src/modules/access/': { statements: 90, branches: 90, functions: 90, lines: 90 },
    './src/modules/audit/': { statements: 90, branches: 90, functions: 90, lines: 90 },
    './src/modules/content/': { statements: 90, branches: 90, functions: 90, lines: 90 },
    './src/modules/students/': { statements: 90, branches: 90, functions: 90, lines: 90 },
  },
};
