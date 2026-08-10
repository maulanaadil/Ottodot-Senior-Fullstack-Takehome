import type {
  Booking,
  BookingDetail,
  ClassSummary,
  Parent,
  PaymentAttempt,
  RosterEntry,
  Student,
  TrialClass,
} from "@repo/db";

export function toClassSummary(
  klass: TrialClass,
  confirmedCount: number,
): ClassSummary {
  return {
    id: klass.id,
    subject: klass.subject,
    title: klass.title,
    startsAt: klass.startsAt.toISOString(),
    capacity: klass.capacity,
    priceCents: klass.priceCents,
    confirmedCount,
    seatsLeft: Math.max(0, klass.capacity - confirmedCount),
  };
}

export function toBookingDetail(
  booking: Booking & {
    student: Student;
    parent: Parent;
    class: TrialClass;
    payments: PaymentAttempt[];
  },
  confirmedCount: number,
): BookingDetail {
  return {
    id: booking.id,
    status: booking.status,
    cancellationReason: booking.cancellationReason,
    amountCents: booking.amountCents,
    confirmedAt: booking.confirmedAt?.toISOString() ?? null,
    createdAt: booking.createdAt.toISOString(),
    student: {
      id: booking.student.id,
      name: booking.student.name,
      level: booking.student.level,
    },
    parent: { id: booking.parent.id, name: booking.parent.name },
    class: toClassSummary(booking.class, confirmedCount),
    payments: booking.payments.map((p) => ({
      id: p.id,
      status: p.status,
      amountCents: p.amountCents,
      providerRef: p.providerRef,
      failureReason: p.failureReason,
      createdAt: p.createdAt.toISOString(),
    })),
  };
}

export function toRosterEntry(
  booking: Booking & { student: Student; parent: Parent },
): RosterEntry {
  return {
    bookingId: booking.id,
    studentName: booking.student.name,
    studentLevel: booking.student.level,
    parentName: booking.parent.name,
    parentEmail: booking.parent.email,
    confirmedAt: booking.confirmedAt?.toISOString() ?? null,
  };
}
