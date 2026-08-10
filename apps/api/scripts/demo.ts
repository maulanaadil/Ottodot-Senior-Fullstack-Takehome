/**
 * Executable walkthrough of every edge case in the brief, run against the
 * seeded dev database: `bun run demo` (reseeds first, so it is repeatable).
 *
 * Uses the service layer directly — the same code paths the HTTP API calls.
 */
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { prisma } from "@repo/db";

import { DomainError } from "../src/lib/errors";
import { bookingService } from "../src/services/booking-service";

let failures = 0;
function check(label: string, ok: boolean, detail = "") {
  console.log(`  ${ok ? "✓" : "✗ FAIL:"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
}

async function expectDomainError(fn: () => Promise<unknown>): Promise<DomainError | null> {
  try {
    await fn();
    return null;
  } catch (err) {
    if (err instanceof DomainError) return err;
    throw err;
  }
}

const seatsLine = async (classId: string) => {
  const { class: klass, roster } = await bookingService.getRoster(classId);
  return `${roster.length}/${klass.capacity} confirmed`;
};

async function main() {
  console.log("Reseeding database...\n");
  const dbPackage = fileURLToPath(new URL("../../../packages/db", import.meta.url));
  execSync("bun run db:seed", { cwd: dbPackage, stdio: "ignore" });

  console.log("1. Duplicate booking — Omar already has a confirmed seat");
  const dup = await expectDomainError(() =>
    bookingService.createBooking({
      parentId: "parent-aisha",
      studentId: "student-omar",
      classId: "class-sci-volcanoes",
    }),
  );
  check("rejected with ALREADY_CONFIRMED", dup?.code === "ALREADY_CONFIRMED", dup?.message);

  console.log("\n2. Payment failure — Zara books Volcanoes, card declines");
  const { booking: zara } = await bookingService.createBooking({
    parentId: "parent-aisha",
    studentId: "student-zara",
    classId: "class-sci-volcanoes",
  });
  const declined = await bookingService.payBooking(zara.id, "declined");
  check("booking is payment_failed", declined.booking.status === "payment_failed");
  check(
    "roster unchanged after the failure",
    (await seatsLine("class-sci-volcanoes")) === "2/4 confirmed",
    await seatsLine("class-sci-volcanoes"),
  );
  const retried = await bookingService.payBooking(zara.id, "success");
  check("retry succeeds and confirms", retried.kind === "confirmed");

  console.log("\n3. Last-seat race — Fraction Frenzy has 3/4 confirmed");
  const { booking: evan } = await bookingService.createBooking({
    parentId: "parent-dana",
    studentId: "student-evan",
    classId: "class-math-fractions",
  });
  const { booking: mia } = await bookingService.createBooking({
    parentId: "parent-dana",
    studentId: "student-mia",
    classId: "class-math-fractions",
  });
  console.log("   Evan and Mia both hold a pending booking and pay at once...");
  const [evanResult, miaResult] = await Promise.all([
    bookingService.payBooking(evan.id, "success"),
    bookingService.payBooking(mia.id, "success"),
  ]);
  const winner = evanResult.kind === "confirmed" ? "Evan" : "Mia";
  const loser = evanResult.kind === "confirmed" ? miaResult : evanResult;
  check(
    "exactly one confirmed",
    [evanResult.kind, miaResult.kind].sort().join(",") === "class_full,confirmed",
    `winner: ${winner}`,
  );
  check(
    "loser cancelled with seat_unavailable and refunded",
    loser.kind === "class_full" &&
      loser.refunded &&
      loser.booking.cancellationReason === "seat_unavailable",
  );
  check(
    "class ends at 4/4 — never oversold",
    (await seatsLine("class-math-fractions")) === "4/4 confirmed",
    await seatsLine("class-math-fractions"),
  );

  console.log("\n4. Full class — Journey to Space is 4/4");
  const full = await expectDomainError(() =>
    bookingService.createBooking({
      parentId: "parent-ben",
      studentId: "student-chloe",
      classId: "class-sci-space",
    }),
  );
  check("rejected with CLASS_FULL", full?.code === "CLASS_FULL", full?.message);

  console.log(`\n${failures === 0 ? "All scenarios passed." : `${failures} check(s) FAILED.`}`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
