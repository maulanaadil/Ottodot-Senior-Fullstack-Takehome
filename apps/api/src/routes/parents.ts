import { Hono } from "hono";

import { bookingService } from "../services/booking-service";

/**
 * Stands in for authentication: the web app lets you "act as" a parent.
 * A real deployment would derive the parent from the session instead of
 * exposing this listing.
 */
export const parentsRoute = new Hono().get("/", async (c) =>
  c.json(await bookingService.listParents()),
);
