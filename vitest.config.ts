import { defineConfig } from 'vitest/config';

// Tests check correctness, not speed, so a busy computer must not fail them. A test that never ends is still caught.
const testTimeout = 30_000;
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'rules', include: ['packages/*/test/**/*.test.ts', 'apps/web/test/**/*.test.ts'], testTimeout } },
      // These use a real PostgreSQL from node_modules, with a fresh database for each file. The browser tests drive the Chrome or Edge already on this computer.
      { test: { name: 'server', include: ['apps/api/test/**/*.test.ts', 'apps/web/test-browser/**/*.test.ts'], globalSetup: ['apps/api/test/global.ts', 'apps/web/test-browser/build.ts'], testTimeout, hookTimeout: 120_000 } },
    ],
  },
});
