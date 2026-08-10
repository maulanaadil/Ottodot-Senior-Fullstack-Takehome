import { beforeEach, describe, expect, it } from "vitest";

import type { BookingDetail, ClassRoster, ClassSummary, PaymentResult } from "@repo/db";

import { createApp } from "../src/app";
import { createClass, createParentWithStudents, resetDb } from "./helpers";

const app = createApp();

const post = (path: string, body: unknown) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

describe("HTTP API", () => {
  beforeEach(resetDb);

  it("lists classes with seat availability", async () => {
    await createClass({ confirmedCount: 3 });

    const res = await app.request("/classes");
    expect(res.status).toBe(200);
    const classes = (await res.json()) as ClassSummary[];
    expect(classes).toHaveLength(1);
    expect(classes[0]).toMatchObject({ confirmedCount: 3, seatsLeft: 1 });
  });

  it("walks the full booking flow over HTTP", async () => {
    const klass = await createClass();
    const { parentId, students } = await createParentWithStudents();
    const input = { parentId, studentId: students[0]!.id, classId: klass.id };

    // Create: 201, then 200 for the idempotent resubmission.
    const created = await post("/bookings", input);
    expect(created.status).toBe(201);
    const booking = (await created.json()) as BookingDetail;
    expect(booking.status).toBe("pending_payment");
    expect((await post("/bookings", input)).status).toBe(200);

    // Declined payment: 402 and payment_failed.
    const declined = await post(`/bookings/${booking.id}/payment`, {
      outcome: "declined",
    });
    expect(declined.status).toBe(402);
    expect(((await declined.json()) as PaymentResult).booking.status).toBe(
      "payment_failed",
    );

    // Retry with success: 200 and confirmed.
    const paid = await post(`/bookings/${booking.id}/payment`, {
      outcome: "success",
    });
    expect(paid.status).toBe(200);
    expect(((await paid.json()) as PaymentResult).kind).toBe("confirmed");

    // Status endpoint shows the full payment history.
    const detail = (await (
      await app.request(`/bookings/${booking.id}`)
    ).json()) as BookingDetail;
    expect(detail.status).toBe("confirmed");
    expect(detail.payments).toHaveLength(2);

    // Roster shows the child exactly once.
    const rosterRes = await app.request(`/classes/${klass.id}/roster`);
    const { roster } = (await rosterRes.json()) as ClassRoster;
    expect(roster.map((r) => r.studentName)).toEqual([students[0]!.name]);
  });

  it("returns 422 for malformed booking input", async () => {
    const res = await post("/bookings", { parentId: "" });
    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("VALIDATION");
  });

  it("returns 404 for an unknown booking", async () => {
    const res = await app.request("/bookings/nope");
    expect(res.status).toBe(404);
  });

  it("returns 409 when booking a full class", async () => {
    const klass = await createClass({ confirmedCount: 4 });
    const { parentId, students } = await createParentWithStudents();

    const res = await post("/bookings", {
      parentId,
      studentId: students[0]!.id,
      classId: klass.id,
    });
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("CLASS_FULL");
  });
});
