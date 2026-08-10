import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { TEST_DATABASE_URL } from "./test-db";

/**
 * Syncs the Prisma schema into the test database once per run. Data cleanup
 * is per-test (resetDb in helpers.ts), so no destructive reset is needed —
 * if the schema ever drifts incompatibly, drop ottodot_trial_test manually.
 */
export default function globalSetup() {
  // cwd = packages/db so bunx resolves the workspace's own prisma version.
  const dbPackage = fileURLToPath(new URL("../../../packages/db", import.meta.url));
  execSync("bunx prisma db push --skip-generate", {
    cwd: dbPackage,
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: "inherit",
  });
}
