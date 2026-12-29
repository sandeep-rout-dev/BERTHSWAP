import { defineConfig } from 'vitest/config';

// Tests check correctness, not speed, so a busy computer must not fail them. A test that never ends is still caught.
const testTimeout = 30_000;
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'rules', include: ['packages/*/test/**/*.test.ts'], testTimeout } },
      // These use a real PostgreSQL from node_modules, with a fresh database for each file.
      { test: { name: 'server', include: ['apps/api/test/**/*.test.ts'], globalSetup: 'apps/api/test/global.ts', testTimeout, hookTimeout: 120_000 } },
    ],
  },
});
