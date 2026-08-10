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

describe("payBooking", () => {
  beforeEach(resetDb);

  it("confirms the booking and records the payment on success", async () => {
    const klass = await createClass();
    const booking = await createPendingBooking(klass.id);

    const result = await bookingService.payBooking(booking.id, "success");

    expect(result.kind).toBe("confirmed");
    expect(result.booking.status).toBe("confirmed");
    expect(result.booking.confirmedAt).not.toBeNull();
    expect(result.booking.payments).toHaveLength(1);
    expect(result.booking.payments[0]!.status).toBe("succeeded");
  });

  it("marks the booking payment_failed on decline and keeps it off the roster", async () => {
    const klass = await createClass();
    const booking = await createPendingBooking(klass.id);

    const result = await bookingService.payBooking(booking.id, "declined");

    expect(result.kind).toBe("declined");
    expect(result.booking.status).toBe("payment_failed");
    expect(result.booking.payments[0]!.status).toBe("failed");
    expect(result.booking.payments[0]!.failureReason).toBe("card_declined");

    const { roster } = await bookingService.getRoster(klass.id);
    expect(roster).toHaveLength(0);
    expect(await confirmedCountOf(klass.id)).toBe(0);
  });

  it("lets a failed payment be retried and confirmed", async () => {
    const klass = await createClass();
    const booking = await createPendingBooking(klass.id);

    await bookingService.payBooking(booking.id, "declined");
    const retry = await bookingService.payBooking(booking.id, "success");

    expect(retry.kind).toBe("confirmed");
    const detail = await bookingService.getBooking(booking.id);
    expect(detail.payments.map((p) => p.status).sort()).toEqual([
      "failed",
      "succeeded",
    ]);
  });

  it("rejects paying an already confirmed booking", async () => {
    const klass = await createClass();
    const booking = await createPendingBooking(klass.id);
    await bookingService.payBooking(booking.id, "success");

    await expect(
      bookingService.payBooking(booking.id, "success"),
    ).rejects.toMatchObject({ code: "ALREADY_CONFIRMED" });
  });

  it("rejects paying a cancelled booking", async () => {
    const klass = await createClass();
    const booking = await createPendingBooking(klass.id);
    await prisma.booking.update({
      where: { id: booking.id },
      data: { status: BookingStatus.cancelled },
    });

    await expect(
      bookingService.payBooking(booking.id, "success"),
    ).rejects.toMatchObject({ code: "INVALID_STATE" });
  });

  it("cancels without charging when the class filled up before payment", async () => {
    const klass = await createClass({ confirmedCount: 3 });
    const booking = await createPendingBooking(klass.id);

    // The last seat goes to someone else while this booking sits unpaid.
    const rival = await createPendingBooking(klass.id);
    await bookingService.payBooking(rival.id, "success");

    const result = await bookingService.payBooking(booking.id, "success");

    expect(result.kind).toBe("class_full");
    expect(result.kind === "class_full" && result.refunded).toBe(false);
    expect(result.booking.status).toBe("cancelled");
    expect(result.booking.cancellationReason).toBe("seat_unavailable");
    // No charge was ever made, so no payment attempt exists.
    expect(result.booking.payments).toHaveLength(0);
    expect(await confirmedCountOf(klass.id)).toBe(4);
  });
});
