import { createWriteStream, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Minimal structured logger: one NDJSON line per event, appended to
 * logs/api.log (override the directory with LOG_DIR), mirrored to the
 * console outside of tests. NDJSON so the file greps/parses trivially:
 *
 *   grep last_seat_race_lost apps/api/logs/api.log | wc -l
 *
 * In production this would be a real logger (pino) shipping to a log store —
 * the event names are the part that matters; they map 1:1 onto the metrics
 * listed under "What I'd monitor" in the README.
 */

type Level = "info" | "warn" | "error";
type LogData = Record<string, string | number | boolean | null | undefined>;

const logDir =
  process.env.LOG_DIR ?? fileURLToPath(new URL("../../logs", import.meta.url));
mkdirSync(logDir, { recursive: true });

const stream = createWriteStream(path.join(logDir, "api.log"), { flags: "a" });
const mirrorToConsole = !process.env.VITEST;

function write(level: Level, event: string, data: LogData = {}): void {
  const ts = new Date().toISOString();
  stream.write(`${JSON.stringify({ ts, level, event, ...data })}\n`);

  if (mirrorToConsole) {
    const fields = Object.entries(data)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `${k}=${String(v)}`)
      .join(" ");
    const line = `[${ts}] ${level.toUpperCase().padEnd(5)} ${event}${fields ? ` ${fields}` : ""}`;
    (level === "error" ? console.error : console.log)(line);
  }
}

export const logger = {
  info: (event: string, data?: LogData) => write("info", event, data),
  warn: (event: string, data?: LogData) => write("warn", event, data),
  error: (event: string, data?: LogData) => write("error", event, data),
};
