/**
 * DTO shapes returned by the API. They live in @repo/db (not the API app) so
 * the web app can `import type` them without depending on server code —
 * type-only imports are erased at build time, so no Prisma runtime ever
 * reaches the browser bundle.
 */

export type BookingStatusValue =
  | "pending_payment"
  | "confirmed"
  | "payment_failed"
  | "cancelled";

export type PaymentStatusValue = "succeeded" | "failed" | "refunded";

export interface ParentSummary {
  id: string;
  name: string;
  email: string;
  students: { id: string; name: string; level: string }[];
}

export interface ClassSummary {
  id: string;
  subject: string;
  title: string;
  startsAt: string;
  capacity: number;
  priceCents: number;
  confirmedCount: number;
  seatsLeft: number;
}

export interface PaymentAttemptSummary {
  id: string;
  status: PaymentStatusValue;
  amountCents: number;
  providerRef: string | null;
  failureReason: string | null;
  createdAt: string;
}

export interface BookingDetail {
  id: string;
  status: BookingStatusValue;
  cancellationReason: string | null;
  amountCents: number;
  confirmedAt: string | null;
  createdAt: string;
  student: { id: string; name: string; level: string };
  parent: { id: string; name: string };
  class: ClassSummary;
  payments: PaymentAttemptSummary[];
}

export interface RosterEntry {
  bookingId: string;
  studentName: string;
  studentLevel: string;
  parentName: string;
  parentEmail: string;
  confirmedAt: string | null;
}

export interface ClassRoster {
  class: ClassSummary;
  roster: RosterEntry[];
  pendingPaymentCount: number;
}

export type PaymentOutcome = "success" | "declined";

export type PaymentResult =
  | { kind: "confirmed"; booking: BookingDetail }
  | { kind: "declined"; booking: BookingDetail }
  | { kind: "class_full"; booking: BookingDetail; refunded: boolean };

export interface RemoveFromRosterResult {
  booking: BookingDetail;
  refunded: boolean;
}

export interface ApiError {
  error: { code: string; message: string };
}
