import { fileURLToPath } from "node:url";

import { config as loadEnv } from "dotenv";

// Load packages/db/.env regardless of which app's cwd we run under, so the
// API, seed script, and tests all resolve the same DATABASE_URL. Existing
// process env (e.g. the test database URL set by vitest) always wins.
loadEnv({ path: fileURLToPath(new URL("../.env", import.meta.url)) });

import { PrismaClient } from "./generated/client";

export type {
  Booking,
  Parent,
  PaymentAttempt,
  Student,
  TrialClass,
} from "./generated/client";
// Native Postgres enums — the generated objects are the single source of
// truth for status values (e.g. BookingStatus.pending_payment).
export { BookingStatus, PaymentStatus, Prisma } from "./generated/client";
export * from "./types";

export const CancellationReason = {
  SeatUnavailable: "seat_unavailable",
  RemovedByAdmin: "removed_by_admin",
} as const;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL is not set. Copy packages/db/.env or point it at your Postgres instance.",
  );
}

export const prisma = new PrismaClient();

export type PrismaTransaction = Parameters<
  Parameters<typeof prisma.$transaction>[0]
>[0];
