// Shared Jest configuration is CommonJS, like Jest’s native config loader.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const unit = require('./jest.config.cjs');

// One Jest run merges Istanbul counters from unit, PostgreSQL and HTTP suites
// by source path before calculating percentages (never averages percentages).
module.exports = {
  ...unit,
  testMatch: [
    '<rootDir>/src/**/*.spec.ts',
    '<rootDir>/test/integration/**/*.integration-spec.ts',
    '<rootDir>/test/e2e/**/*.e2e-spec.ts',
  ],
  testTimeout: 120000,
  coverageDirectory: 'coverage/combined',
  coverageReporters: ['text', 'json', 'json-summary', 'lcov', 'html'],
  coverageThreshold: {
    global: { statements: 90, functions: 90, lines: 90, branches: 85 },
  },
  collectCoverage: true,
};
