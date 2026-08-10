import { Hono } from "hono";
import { z } from "zod";

import { bookingService } from "../services/booking-service";

const createBookingSchema = z.object({
  parentId: z.string().min(1),
  studentId: z.string().min(1),
  classId: z.string().min(1),
});

// The mock gateway takes the desired outcome in place of card details.
const paymentSchema = z.object({
  outcome: z.enum(["success", "declined"]),
});

export const bookingsRoute = new Hono()
  .post("/", async (c) => {
    const input = createBookingSchema.parse(await c.req.json());
    const { booking, reused } = await bookingService.createBooking(input);
    return c.json(booking, reused ? 200 : 201);
  })
  .get("/:id", async (c) =>
    c.json(await bookingService.getBooking(c.req.param("id"))),
  )
  .post("/:id/payment", async (c) => {
    const { outcome } = paymentSchema.parse(await c.req.json());
    const result = await bookingService.payBooking(c.req.param("id"), outcome);
    const status =
      result.kind === "confirmed" ? 200 : result.kind === "declined" ? 402 : 409;
    return c.json(result, status);
  })
  // Admin: remove a confirmed student from the roster (refunds + frees the
  // seat). Would sit behind an admin role in production, like the roster view.
  .post("/:id/cancel", async (c) =>
    c.json(await bookingService.removeFromRoster(c.req.param("id"))),
  );
