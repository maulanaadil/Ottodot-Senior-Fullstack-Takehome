/**
 * Typed client for the booking API. DTO types come from @repo/db as
 * type-only imports, so the web bundle stays free of server code.
 */
import type {
  ApiError,
  BookingDetail,
  ClassRoster,
  ClassSummary,
  ParentSummary,
  PaymentOutcome,
  PaymentResult,
  RemoveFromRosterResult,
} from "@repo/db";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

/** A structured error response from the API (validation, duplicate, etc.). */
export class ApiRequestError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

function isApiError(body: unknown): body is ApiError {
  return typeof body === "object" && body !== null && "error" in body;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { cache: "no-store", ...init });
  const body: unknown = await res.json();
  if (isApiError(body)) {
    throw new ApiRequestError(body.error.code, body.error.message, res.status);
  }
  // Non-2xx payment responses (402 declined, 409 class_full) still carry a
  // PaymentResult body — the caller renders them as outcomes, not errors.
  return body as T;
}

const post = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export const getParents = () => request<ParentSummary[]>("/parents");

export const getClasses = () => request<ClassSummary[]>("/classes");

export const getBooking = (id: string) =>
  request<BookingDetail>(`/bookings/${id}`);

export const getRoster = (classId: string) =>
  request<ClassRoster>(`/classes/${classId}/roster`);

export const createBooking = (input: {
  parentId: string;
  studentId: string;
  classId: string;
}) => request<BookingDetail>("/bookings", post(input));

export const payBooking = (id: string, outcome: PaymentOutcome) =>
  request<PaymentResult>(`/bookings/${id}/payment`, post({ outcome }));

/** Admin: remove a confirmed student from the roster (refunds the payment). */
export const removeFromRoster = (bookingId: string) =>
  request<RemoveFromRosterResult>(`/bookings/${bookingId}/cancel`, {
    method: "POST",
  });
