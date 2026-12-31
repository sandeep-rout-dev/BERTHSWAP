import { defineConfig } from 'vitest/config';

// Tests check correctness, not speed, so a busy computer must not fail them. A test that never ends is still caught.
const testTimeout = 30_000;
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'rules', include: ['packages/*/test/**/*.test.ts', 'apps/web/test/**/*.test.ts'], testTimeout } },
      // These use a real PostgreSQL from node_modules, with a fresh database for each file. The browser tests drive the Chrome or Edge already on this computer.
      { test: { name: 'server', include: ['apps/api/test/**/*.test.ts', 'apps/web/test-browser/**/*.test.ts', 'apps/real/test/**/*.test.ts'], globalSetup: ['apps/api/test/global.ts', 'apps/web/test-browser/build.ts', 'apps/real/test/build.ts'], testTimeout, hookTimeout: 120_000 } },
      // The phone app, on its own because it needs its own install: npm run check:mobile.
      { test: { name: 'phone', include: ['apps/mobile/test/**/*.test.ts'], globalSetup: ['apps/api/test/global.ts', 'apps/web/test-browser/build.ts', 'apps/mobile/test/build.ts'], testTimeout: 90_000, hookTimeout: 240_000 } },
    ],
  },
});
