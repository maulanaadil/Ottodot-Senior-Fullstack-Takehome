import { beforeEach, describe, expect, it } from "vitest";

import { BookingStatus, prisma } from "@repo/db";

import { DomainError } from "../src/lib/errors";
import { bookingService } from "../src/services/booking-service";
import { createClass, createParentWithStudents, resetDb } from "./helpers";

describe("createBooking", () => {
  beforeEach(resetDb);

  it("creates a pending_payment booking for a valid child and class", async () => {
    const klass = await createClass();
    const { parentId, students } = await createParentWithStudents();

    const { booking, reused } = await bookingService.createBooking({
      parentId,
      studentId: students[0]!.id,
      classId: klass.id,
    });

    expect(reused).toBe(false);
    expect(booking.status).toBe("pending_payment");
    expect(booking.amountCents).toBe(klass.priceCents);
    expect(booking.class.seatsLeft).toBe(4);
  });

  it("rejects a booking for a child that already has a confirmed seat", async () => {
    const klass = await createClass();
    const { parentId, students } = await createParentWithStudents();
    const input = { parentId, studentId: students[0]!.id, classId: klass.id };

    const { booking } = await bookingService.createBooking(input);
    await bookingService.payBooking(booking.id, "success");

    await expect(bookingService.createBooking(input)).rejects.toMatchObject({
      code: "ALREADY_CONFIRMED",
    });
    expect(await prisma.booking.count()).toBe(1);
  });

  it("returns the existing booking when one is still pending payment", async () => {
    const klass = await createClass();
    const { parentId, students } = await createParentWithStudents();
    const input = { parentId, studentId: students[0]!.id, classId: klass.id };

    const first = await bookingService.createBooking(input);
    const second = await bookingService.createBooking(input);

    expect(second.reused).toBe(true);
    expect(second.booking.id).toBe(first.booking.id);
    expect(await prisma.booking.count()).toBe(1);
  });

  it("revives a payment_failed booking instead of inserting a duplicate", async () => {
    const klass = await createClass();
    const { parentId, students } = await createParentWithStudents();
    const input = { parentId, studentId: students[0]!.id, classId: klass.id };

    const { booking } = await bookingService.createBooking(input);
    await bookingService.payBooking(booking.id, "declined");

    const retried = await bookingService.createBooking(input);
    expect(retried.reused).toBe(true);
    expect(retried.booking.id).toBe(booking.id);
    expect(retried.booking.status).toBe("pending_payment");
    expect(await prisma.booking.count()).toBe(1);
  });

  it("collapses concurrent submissions for the same child into one row", async () => {
    const klass = await createClass();
    const { parentId, students } = await createParentWithStudents();
    const input = { parentId, studentId: students[0]!.id, classId: klass.id };

    const [a, b] = await Promise.all([
      bookingService.createBooking(input),
      bookingService.createBooking(input),
    ]);

    expect(a.booking.id).toBe(b.booking.id);
    expect(await prisma.booking.count()).toBe(1);
  });

  it("rejects new bookings for a full class", async () => {
    const klass = await createClass({ confirmedCount: 4 });
    const { parentId, students } = await createParentWithStudents();

    await expect(
      bookingService.createBooking({
        parentId,
        studentId: students[0]!.id,
        classId: klass.id,
      }),
    ).rejects.toMatchObject({ code: "CLASS_FULL" });
  });

  it("rejects a student that does not belong to the parent", async () => {
    const klass = await createClass();
    const { students } = await createParentWithStudents();
    const { parentId: otherParent } = await createParentWithStudents();

    const attempt = bookingService.createBooking({
      parentId: otherParent,
      studentId: students[0]!.id,
      classId: klass.id,
    });
    await expect(attempt).rejects.toBeInstanceOf(DomainError);
    await expect(attempt).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("keeps a confirmed seat when the booking status is cancelled and rebooked", async () => {
    const klass = await createClass({ confirmedCount: 3 });
    const { parentId, students } = await createParentWithStudents();
    const input = { parentId, studentId: students[0]!.id, classId: klass.id };

    const { booking } = await bookingService.createBooking(input);
    await prisma.booking.update({
      where: { id: booking.id },
      data: { status: BookingStatus.cancelled, cancellationReason: "seat_unavailable" },
    });

    const rebooked = await bookingService.createBooking(input);
    expect(rebooked.booking.status).toBe("pending_payment");
    expect(rebooked.booking.id).toBe(booking.id);
  });
});
