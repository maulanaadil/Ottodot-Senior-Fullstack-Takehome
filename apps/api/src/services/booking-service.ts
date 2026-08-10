import {
  BookingStatus,
  CancellationReason,
  Prisma,
  PaymentStatus,
  prisma,
  type BookingDetail,
  type ClassRoster,
  type ClassSummary,
  type ParentSummary,
  type PaymentOutcome,
  type PaymentResult,
  type RemoveFromRosterResult,
} from "@repo/db";

import { DomainError } from "../lib/errors";
import { logger } from "../lib/logger";
import { mockPaymentGateway, type PaymentGateway } from "./payment-gateway";
import { toBookingDetail, toClassSummary, toRosterEntry } from "./serializers";

/** Statuses from which a payment attempt is allowed. */
const PAYABLE_STATUSES = [
  BookingStatus.pending_payment,
  BookingStatus.payment_failed,
];

/** Internal signal: the class filled up before this booking could confirm. */
class SeatUnavailableError extends Error {}

/** Internal signal: the booking left a payable state mid-payment (e.g. a
 * concurrent request already confirmed it). */
class BookingNotPayableError extends Error {}

const countConfirmed = (classId: string) =>
  prisma.booking.count({
    where: { classId, status: BookingStatus.confirmed },
  });

export function createBookingService(gateway: PaymentGateway = mockPaymentGateway) {
  async function listParents(): Promise<ParentSummary[]> {
    const parents = await prisma.parent.findMany({
      include: { students: { orderBy: { name: "asc" } } },
      orderBy: { name: "asc" },
    });
    return parents.map((p) => ({
      id: p.id,
      name: p.name,
      email: p.email,
      students: p.students.map((s) => ({
        id: s.id,
        name: s.name,
        level: s.level,
      })),
    }));
  }

  async function listClasses(): Promise<ClassSummary[]> {
    const [classes, grouped] = await Promise.all([
      prisma.trialClass.findMany({ orderBy: { startsAt: "asc" } }),
      prisma.booking.groupBy({
        by: ["classId"],
        where: { status: BookingStatus.confirmed },
        _count: { _all: true },
      }),
    ]);
    const confirmedByClass = new Map(
      grouped.map((g) => [g.classId, g._count._all]),
    );
    return classes.map((c) =>
      toClassSummary(c, confirmedByClass.get(c.id) ?? 0),
    );
  }

  async function getBooking(bookingId: string): Promise<BookingDetail> {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        student: true,
        parent: true,
        class: true,
        payments: { orderBy: { createdAt: "desc" } },
      },
    });
    if (!booking) {
      throw new DomainError("NOT_FOUND", "Booking not found.", 404);
    }
    return toBookingDetail(booking, await countConfirmed(booking.classId));
  }

  async function getRoster(classId: string): Promise<ClassRoster> {
    const klass = await prisma.trialClass.findUnique({
      where: { id: classId },
      include: {
        bookings: {
          where: {
            status: {
              in: [BookingStatus.confirmed, BookingStatus.pending_payment],
            },
          },
          include: { student: true, parent: true },
          orderBy: { confirmedAt: "asc" },
        },
      },
    });
    if (!klass) {
      throw new DomainError("NOT_FOUND", "Trial class not found.", 404);
    }
    const confirmed = klass.bookings.filter(
      (b) => b.status === BookingStatus.confirmed,
    );
    return {
      class: toClassSummary(klass, confirmed.length),
      roster: confirmed.map(toRosterEntry),
      pendingPaymentCount: klass.bookings.length - confirmed.length,
    };
  }

  /**
   * Creates (or revives) the single booking row for (student, class).
   *
   * The availability check here is best-effort UX — the enforced check is the
   * one inside confirmSeat. If two parents create bookings for the last seat
   * simultaneously, both get a pending booking and payment decides the winner.
   */
  async function createBooking(input: {
    parentId: string;
    studentId: string;
    classId: string;
  }): Promise<{ booking: BookingDetail; reused: boolean }> {
    const [student, klass] = await Promise.all([
      prisma.student.findUnique({ where: { id: input.studentId } }),
      prisma.trialClass.findUnique({ where: { id: input.classId } }),
    ]);
    if (!student || student.parentId !== input.parentId) {
      throw new DomainError(
        "VALIDATION",
        "Student not found under this parent account.",
        422,
      );
    }
    if (!klass) {
      throw new DomainError("NOT_FOUND", "Trial class not found.", 404);
    }
    if (klass.startsAt <= new Date()) {
      throw new DomainError("VALIDATION", "This class has already started.", 422);
    }

    const uniqueKey = {
      studentId_classId: { studentId: input.studentId, classId: input.classId },
    };
    const existing = await prisma.booking.findUnique({ where: uniqueKey });
    if (existing) return reviveExisting(existing.id);

    if ((await countConfirmed(klass.id)) >= klass.capacity) {
      throw new DomainError("CLASS_FULL", "This class is fully booked.", 409);
    }

    try {
      const created = await prisma.booking.create({
        data: {
          parentId: input.parentId,
          studentId: input.studentId,
          classId: input.classId,
          status: BookingStatus.pending_payment,
          amountCents: klass.priceCents,
        },
      });
      logger.info("booking_created", {
        bookingId: created.id,
        studentId: input.studentId,
        classId: input.classId,
      });
      return { booking: await getBooking(created.id), reused: false };
    } catch (err) {
      // Two concurrent submissions for the same (student, class): the unique
      // constraint rejects the second insert; treat it as "booking exists".
      if (isUniqueViolation(err)) {
        const raced = await prisma.booking.findUnique({ where: uniqueKey });
        if (raced) return reviveExisting(raced.id);
      }
      throw err;
    }
  }

  /**
   * Applies the duplicate policy to the existing (student, class) row:
   *  - confirmed        -> reject, the child already has the seat
   *  - pending_payment  -> hand the same booking back (idempotent resume)
   *  - failed/cancelled -> reset to pending_payment for a retry
   */
  async function reviveExisting(
    bookingId: string,
  ): Promise<{ booking: BookingDetail; reused: boolean }> {
    const existing = await getBooking(bookingId);
    switch (existing.status) {
      case "confirmed":
        logger.warn("duplicate_booking_rejected", {
          bookingId,
          studentId: existing.student.id,
          classId: existing.class.id,
        });
        throw new DomainError(
          "ALREADY_CONFIRMED",
          `${existing.student.name} already has a confirmed seat in this class.`,
          409,
        );
      case "pending_payment":
        return { booking: existing, reused: true };
      default: {
        const revived = await prisma.booking.updateMany({
          where: {
            id: bookingId,
            status: {
              in: [BookingStatus.payment_failed, BookingStatus.cancelled],
            },
          },
          data: {
            status: BookingStatus.pending_payment,
            cancellationReason: null,
          },
        });
        if (revived.count === 0) {
          throw new DomainError(
            "CONFLICT",
            "This booking just changed — refresh and try again.",
            409,
          );
        }
        return { booking: await getBooking(bookingId), reused: true };
      }
    }
  }

  /**
   * Runs the mock payment and, on success, claims a seat atomically.
   *
   * Charging happens OUTSIDE the seat-claim transaction (a payment provider
   * is an external call; holding row locks across it would stall every other
   * booking for the class). The price of that choice is the last-seat race:
   * a charge can succeed and still lose the seat, in which case we refund and
   * cancel. See confirmSeat for the invariant enforcement.
   */
  async function payBooking(
    bookingId: string,
    outcome: PaymentOutcome,
  ): Promise<PaymentResult> {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: { class: true },
    });
    if (!booking) {
      throw new DomainError("NOT_FOUND", "Booking not found.", 404);
    }
    if (booking.status === BookingStatus.confirmed) {
      throw new DomainError(
        "ALREADY_CONFIRMED",
        "This booking is already confirmed.",
        409,
      );
    }
    if (booking.status === BookingStatus.cancelled) {
      throw new DomainError(
        "INVALID_STATE",
        "This booking was cancelled. Please start a new booking.",
        409,
      );
    }

    // Fail fast if the class filled up while this booking sat unpaid:
    // cancel it without charging the parent at all.
    if ((await countConfirmed(booking.classId)) >= booking.class.capacity) {
      await cancelSeatUnavailable(bookingId);
      logger.warn("seat_unavailable_before_charge", {
        bookingId,
        classId: booking.classId,
      });
      return {
        kind: "class_full",
        refunded: false,
        booking: await getBooking(bookingId),
      };
    }

    const charge = await gateway.charge({
      bookingId,
      amountCents: booking.amountCents,
      outcome,
    });

    if (!charge.ok) {
      await prisma.$transaction([
        prisma.paymentAttempt.create({
          data: {
            bookingId,
            status: PaymentStatus.failed,
            amountCents: booking.amountCents,
            providerRef: charge.ref,
            failureReason: charge.failureReason,
          },
        }),
        prisma.booking.updateMany({
          where: { id: bookingId, status: { in: PAYABLE_STATUSES } },
          data: { status: BookingStatus.payment_failed },
        }),
      ]);
      logger.warn("payment_declined", {
        bookingId,
        providerRef: charge.ref,
        reason: charge.failureReason,
      });
      return { kind: "declined", booking: await getBooking(bookingId) };
    }

    const attempt = await prisma.paymentAttempt.create({
      data: {
        bookingId,
        status: PaymentStatus.succeeded,
        amountCents: booking.amountCents,
        providerRef: charge.ref,
      },
    });

    try {
      await confirmSeat(bookingId, booking.classId);
    } catch (err) {
      if (err instanceof SeatUnavailableError) {
        // Lost the last-seat race after a successful charge: refund, cancel.
        await gateway.refund(charge.ref);
        await prisma.$transaction([
          prisma.paymentAttempt.update({
            where: { id: attempt.id },
            data: { status: PaymentStatus.refunded },
          }),
          prisma.booking.update({
            where: { id: bookingId },
            data: {
              status: BookingStatus.cancelled,
              cancellationReason: CancellationReason.SeatUnavailable,
            },
          }),
        ]);
        logger.warn("last_seat_race_lost", {
          bookingId,
          classId: booking.classId,
          providerRef: charge.ref,
          refunded: true,
        });
        return {
          kind: "class_full",
          refunded: true,
          booking: await getBooking(bookingId),
        };
      }
      if (err instanceof BookingNotPayableError) {
        // A concurrent request already settled this booking (e.g. double-pay
        // race on one booking). Keep its state, refund the duplicate charge.
        await gateway.refund(charge.ref);
        await prisma.paymentAttempt.update({
          where: { id: attempt.id },
          data: { status: PaymentStatus.refunded, failureReason: "duplicate_payment" },
        });
        logger.warn("duplicate_payment_refunded", {
          bookingId,
          providerRef: charge.ref,
        });
        throw new DomainError(
          "ALREADY_CONFIRMED",
          "This booking was already processed; the duplicate charge was refunded.",
          409,
        );
      }
      throw err;
    }

    logger.info("booking_confirmed", {
      bookingId,
      classId: booking.classId,
      providerRef: charge.ref,
    });
    return { kind: "confirmed", booking: await getBooking(bookingId) };
  }

  /**
   * The seat-cap invariant lives here and only here.
   *
   * SELECT ... FOR UPDATE on the TrialClass row serializes all confirmations
   * for one class: whoever holds the lock recounts confirmed bookings and
   * either takes a seat or learns the class is full. Concurrent transactions
   * block on the lock and then see the winner's committed row in their
   * recount, so the cap can never be oversold — regardless of how many API
   * instances are running, because the lock lives in Postgres.
   */
  async function confirmSeat(bookingId: string, classId: string): Promise<void> {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM trial_classes WHERE id = ${classId} FOR UPDATE`;

      const [klass, confirmedCount] = await Promise.all([
        tx.trialClass.findUniqueOrThrow({ where: { id: classId } }),
        tx.booking.count({
          where: { classId, status: BookingStatus.confirmed },
        }),
      ]);
      if (confirmedCount >= klass.capacity) {
        throw new SeatUnavailableError();
      }

      // Guarded transition: only a still-payable booking may take the seat.
      const updated = await tx.booking.updateMany({
        where: { id: bookingId, status: { in: PAYABLE_STATUSES } },
        data: { status: BookingStatus.confirmed, confirmedAt: new Date() },
      });
      if (updated.count === 0) {
        throw new BookingNotPayableError();
      }
    });
  }

  /**
   * Admin action: take a confirmed student off the roster, refund their
   * payment, and free the seat.
   *
   * No class lock is needed here — removal only ever decreases the confirmed
   * count, so it cannot violate the capacity invariant. The status-guarded
   * update makes concurrent double-removals collapse to one (the second sees
   * count 0 and rejects). The freed seat is claimable immediately through the
   * normal confirmSeat path, and the removed child may rebook (the cancelled
   * row revives via createBooking).
   */
  async function removeFromRoster(
    bookingId: string,
  ): Promise<RemoveFromRosterResult> {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: { payments: true },
    });
    if (!booking) {
      throw new DomainError("NOT_FOUND", "Booking not found.", 404);
    }

    const removed = await prisma.booking.updateMany({
      where: { id: bookingId, status: BookingStatus.confirmed },
      data: {
        status: BookingStatus.cancelled,
        cancellationReason: CancellationReason.RemovedByAdmin,
      },
    });
    if (removed.count === 0) {
      throw new DomainError(
        "INVALID_STATE",
        "Only confirmed bookings can be removed from the roster.",
        409,
      );
    }

    // The parent paid for this seat — removing them refunds it (mock).
    const paid = booking.payments.find(
      (p) => p.status === PaymentStatus.succeeded,
    );
    if (paid) {
      await gateway.refund(paid.providerRef ?? "");
      await prisma.paymentAttempt.update({
        where: { id: paid.id },
        data: { status: PaymentStatus.refunded },
      });
    }

    logger.warn("roster_removed_by_admin", {
      bookingId,
      classId: booking.classId,
      studentId: booking.studentId,
      refunded: Boolean(paid),
    });
    return { booking: await getBooking(bookingId), refunded: Boolean(paid) };
  }

  async function cancelSeatUnavailable(bookingId: string): Promise<void> {
    await prisma.booking.updateMany({
      where: { id: bookingId, status: { in: PAYABLE_STATUSES } },
      data: {
        status: BookingStatus.cancelled,
        cancellationReason: CancellationReason.SeatUnavailable,
      },
    });
  }

  return {
    listParents,
    listClasses,
    getBooking,
    getRoster,
    createBooking,
    payBooking,
    removeFromRoster,
  };
}

function isUniqueViolation(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002"
  );
}

export type BookingService = ReturnType<typeof createBookingService>;
export const bookingService = createBookingService();
