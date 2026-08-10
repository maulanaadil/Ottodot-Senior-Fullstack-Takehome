import { defineConfig } from "vitest/config";

import { TEST_DATABASE_URL } from "./tests/test-db";

export default defineConfig({
  test: {
    globalSetup: "./tests/global-setup.ts",
    // All suites share one test database, so run files sequentially.
    // Concurrency inside the race tests comes from Promise.all, not workers.
    fileParallelism: false,
    env: { DATABASE_URL: TEST_DATABASE_URL },
    testTimeout: 15_000,
  },
});
