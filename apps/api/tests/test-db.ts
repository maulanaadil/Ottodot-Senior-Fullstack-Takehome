/**
 * The tests run against a dedicated database so `bun run test` never touches
 * seeded demo data. Override with TEST_DATABASE_URL if your Postgres differs.
 */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://postgres:postgres@localhost:5432/ottodot_trial_test";
