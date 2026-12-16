module.exports = {
  rootDir: '.',
  modulePathIgnorePatterns: ['<rootDir>/.claude/worktrees/'],
  testMatch: ['<rootDir>/src/**/*.spec.ts'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }] },
  testEnvironment: 'node',
  clearMocks: true,
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.spec.ts',
    '!src/main.ts',
    '!src/**/*.module.ts',
    '!src/**/entities/*.ts',
    '!src/database/migrations/*.ts',
    '!src/database/data-source.ts',
    '!src/config/*.config.ts',
  ],
  coverageDirectory: 'coverage/unit',
};
