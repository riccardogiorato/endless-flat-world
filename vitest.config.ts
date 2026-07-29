import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    // V0 ships no unit tests; V1 adds determinism/coordinate suites.
    passWithNoTests: true,
  },
});
