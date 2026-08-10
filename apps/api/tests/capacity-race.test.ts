import { beforeEach, describe, expect, it } from "vitest";

import { BookingStatus, prisma } from "@repo/db";

import { bookingService } from "../src/services/booking-service";
import {
  confirmedCountOf,
  createClass,
  createParentWithStudents,
  resetDb,
} from "./helpers";

async function createPendingBooking(classId: string) {
  const { parentId, students } = await createParentWithStudents();
  const { booking } = await bookingService.createBooking({
    parentId,
    studentId: students[0]!.id,
    classId,
  });
  return booking;
}

describe("seat capacity under concurrency", () => {
  beforeEach(resetDb);

  it("never confirms more than the class capacity", async () => {
    const klass = await createClass({ confirmedCount: 3 });
    const booking = await createPendingBooking(klass.id);

    const result = await bookingService.payBooking(booking.id, "success");

    expect(result.kind).toBe("confirmed");
    expect(await confirmedCountOf(klass.id)).toBe(4);
  });

  it("last-seat race: both users pass checkout, exactly one gets the seat", async () => {
    // The brief's scenario: 3 confirmed, one seat left. A and B both created a
    // pending booking (both saw "1 seat left") and both complete payment.
    const klass = await createClass({ confirmedCount: 3 });
    const bookingA = await createPendingBooking(klass.id);
    const bookingB = await createPendingBooking(klass.id);

    const [resultA, resultB] = await Promise.all([
      bookingService.payBooking(bookingA.id, "success"),
      bookingService.payBooking(bookingB.id, "success"),
    ]);

    const kinds = [resultA.kind, resultB.kind].sort();
    expect(kinds).toEqual(["class_full", "confirmed"]);

    const loser = resultA.kind === "class_full" ? resultA : resultB;
    const winner = resultA.kind === "confirmed" ? resultA : resultB;

    expect(winner.booking.status).toBe("confirmed");
    expect(loser.booking.status).toBe("cancelled");
    expect(loser.booking.cancellationReason).toBe("seat_unavailable");
    // The loser was already charged when the race resolved, so the charge
    // must have been refunded.
    expect(loser.kind === "class_full" && loser.refunded).toBe(true);
    expect(loser.booking.payments[0]!.status).toBe("refunded");

    // The invariant the whole exercise is about:
    expect(await confirmedCountOf(klass.id)).toBe(4);
    const { roster } = await bookingService.getRoster(klass.id);
    expect(roster).toHaveLength(4);
  });

  it("both users win when two seats are still available", async () => {
    const klass = await createClass({ confirmedCount: 2 });
    const bookingA = await createPendingBooking(klass.id);
    const bookingB = await createPendingBooking(klass.id);

    const results = await Promise.all([
      bookingService.payBooking(bookingA.id, "success"),
      bookingService.payBooking(bookingB.id, "success"),
    ]);

    expect(results.map((r) => r.kind)).toEqual(["confirmed", "confirmed"]);
    expect(await confirmedCountOf(klass.id)).toBe(4);
  });

  it("a stampede of five payments for four seats confirms exactly four", async () => {
    const klass = await createClass();
    const bookings = await Promise.all(
      Array.from({ length: 5 }, () => createPendingBooking(klass.id)),
    );

    const results = await Promise.all(
      bookings.map((b) => bookingService.payBooking(b.id, "success")),
    );

    const confirmed = results.filter((r) => r.kind === "confirmed");
    const rejected = results.filter((r) => r.kind === "class_full");
    expect(confirmed).toHaveLength(4);
    expect(rejected).toHaveLength(1);
    expect(await confirmedCountOf(klass.id)).toBe(4);
  });

  it("double-paying one booking confirms once and refunds the duplicate charge", async () => {
    const klass = await createClass();
    const booking = await createPendingBooking(klass.id);

    const results = await Promise.allSettled([
      bookingService.payBooking(booking.id, "success"),
      bookingService.payBooking(booking.id, "success"),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(
      rejected[0]!.status === "rejected" && rejected[0]!.reason.code,
    ).toBe("ALREADY_CONFIRMED");

    expect(
      await prisma.booking.count({
        where: { id: booking.id, status: BookingStatus.confirmed },
      }),
    ).toBe(1);
    const attempts = await prisma.paymentAttempt.findMany({
      where: { bookingId: booking.id },
    });
    expect(attempts.map((a) => a.status).sort()).toEqual([
      "refunded",
      "succeeded",
    ]);
  });
});
