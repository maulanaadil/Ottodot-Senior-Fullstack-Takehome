import { beforeEach, describe, expect, it } from "vitest";

import type { RemoveFromRosterResult } from "@repo/db";

import { createApp } from "../src/app";
import { bookingService } from "../src/services/booking-service";
import {
  confirmedCountOf,
  createClass,
  createParentWithStudents,
  resetDb,
} from "./helpers";

async function createConfirmedBooking(classId: string) {
  const { parentId, students } = await createParentWithStudents();
  const { booking } = await bookingService.createBooking({
    parentId,
    studentId: students[0]!.id,
    classId,
  });
  await bookingService.payBooking(booking.id, "success");
  return { bookingId: booking.id, parentId, studentId: students[0]!.id };
}

describe("removeFromRoster (admin)", () => {
  beforeEach(resetDb);

  it("cancels the booking, refunds the payment, and frees the seat", async () => {
    const klass = await createClass({ confirmedCount: 3 });
    const { bookingId } = await createConfirmedBooking(klass.id);
    expect(await confirmedCountOf(klass.id)).toBe(4);

    const result = await bookingService.removeFromRoster(bookingId);

    expect(result.refunded).toBe(true);
    expect(result.booking.status).toBe("cancelled");
    expect(result.booking.cancellationReason).toBe("removed_by_admin");
    expect(result.booking.payments[0]!.status).toBe("refunded");

    expect(await confirmedCountOf(klass.id)).toBe(3);
    const { roster, class: summary } = await bookingService.getRoster(klass.id);
    expect(roster).toHaveLength(3);
    expect(summary.seatsLeft).toBe(1);
  });

  it("rejects removing a booking that is not confirmed", async () => {
    const klass = await createClass();
    const { parentId, students } = await createParentWithStudents();
    const { booking } = await bookingService.createBooking({
      parentId,
      studentId: students[0]!.id,
      classId: klass.id,
    });

    await expect(
      bookingService.removeFromRoster(booking.id),
    ).rejects.toMatchObject({ code: "INVALID_STATE" });
    await expect(
      bookingService.removeFromRoster("missing-id"),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("lets another student claim the freed seat in a previously full class", async () => {
    const klass = await createClass({ confirmedCount: 3 });
    const { bookingId } = await createConfirmedBooking(klass.id); // now 4/4

    await bookingService.removeFromRoster(bookingId);

    const successor = await createConfirmedBooking(klass.id);
    const detail = await bookingService.getBooking(successor.bookingId);
    expect(detail.status).toBe("confirmed");
    expect(await confirmedCountOf(klass.id)).toBe(4);
  });

  it("lets the removed child rebook the same class", async () => {
    const klass = await createClass();
    const removed = await createConfirmedBooking(klass.id);
    await bookingService.removeFromRoster(removed.bookingId);

    const rebooked = await bookingService.createBooking({
      parentId: removed.parentId,
      studentId: removed.studentId,
      classId: klass.id,
    });

    expect(rebooked.reused).toBe(true);
    expect(rebooked.booking.id).toBe(removed.bookingId);
    expect(rebooked.booking.status).toBe("pending_payment");
    expect(rebooked.booking.cancellationReason).toBeNull();
  });

  it("removes over HTTP via POST /bookings/:id/cancel", async () => {
    const klass = await createClass();
    const { bookingId } = await createConfirmedBooking(klass.id);

    const app = createApp();
    const res = await app.request(`/bookings/${bookingId}/cancel`, {
      method: "POST",
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as RemoveFromRosterResult;
    expect(body.refunded).toBe(true);
    expect(body.booking.status).toBe("cancelled");
  });
});
