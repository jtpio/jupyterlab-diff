module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['**/src/__tests__/**/*.spec.ts'],
  modulePathIgnorePatterns: ['<rootDir>/jupyterlab_diff/']
};
