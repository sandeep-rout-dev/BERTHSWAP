import { defineConfig } from 'vitest/config';

// Tests check correctness, not speed, so a busy computer must not fail them. A test that never ends is still caught.
export default defineConfig({ test: { testTimeout: 30_000 } });
