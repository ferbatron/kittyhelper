module.exports = {
  preset: 'jest-expo',
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.test.ts'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  testTimeout: 30000,
  collectCoverageFrom: [
    'src/core/domain/**/*.ts',
    'src/modules/**/domain/**/*.ts',
    'src/modules/**/application/*service.ts',
  ],
};
