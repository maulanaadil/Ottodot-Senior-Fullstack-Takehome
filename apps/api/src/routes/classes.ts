import { Hono } from "hono";

import { bookingService } from "../services/booking-service";

export const classesRoute = new Hono()
  .get("/", async (c) => c.json(await bookingService.listClasses()))
  // Roster for admins/teachers. Unauthenticated for the demo (see README).
  .get("/:id/roster", async (c) =>
    c.json(await bookingService.getRoster(c.req.param("id"))),
  );
