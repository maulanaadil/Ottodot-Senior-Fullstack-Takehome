import { Hono } from "hono";
import { cors } from "hono/cors";
import { ZodError } from "zod";

import { DomainError } from "./lib/errors";
import { logger } from "./lib/logger";
import { bookingsRoute } from "./routes/bookings";
import { classesRoute } from "./routes/classes";
import { parentsRoute } from "./routes/parents";

export function createApp() {
  const app = new Hono();

  // Demo-wide open CORS; production would pin this to the web origin.
  app.use("*", cors());

  // Access log — every request lands in logs/api.log for tracing.
  app.use("*", async (c, next) => {
    const start = performance.now();
    await next();
    if (c.req.path !== "/health") {
      logger.info("http_request", {
        method: c.req.method,
        path: c.req.path,
        status: c.res.status,
        durationMs: Math.round(performance.now() - start),
      });
    }
  });

  app.get("/health", (c) => c.json({ ok: true }));
  app.route("/parents", parentsRoute);
  app.route("/classes", classesRoute);
  app.route("/bookings", bookingsRoute);

  app.notFound((c) =>
    c.json({ error: { code: "NOT_FOUND", message: "Route not found." } }, 404),
  );

  app.onError((err, c) => {
    if (err instanceof DomainError) {
      return c.json(
        { error: { code: err.code, message: err.message } },
        err.httpStatus,
      );
    }
    if (err instanceof ZodError) {
      const message = err.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ");
      return c.json({ error: { code: "VALIDATION", message } }, 422);
    }
    if (err instanceof SyntaxError) {
      return c.json(
        { error: { code: "VALIDATION", message: "Invalid JSON body." } },
        400,
      );
    }
    logger.error("unhandled_error", {
      path: c.req.path,
      message: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });
    return c.json(
      { error: { code: "INTERNAL", message: "Unexpected server error." } },
      500,
    );
  });

  return app;
}
