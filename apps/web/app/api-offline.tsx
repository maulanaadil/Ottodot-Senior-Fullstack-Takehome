import { Card } from "@repo/ui/card";

/** Rendered when a server component cannot reach the booking API. */
export function ApiOffline() {
  return (
    <main className="mx-auto max-w-4xl px-6 py-8">
      <Card>
        <h2 className="text-lg font-bold">Booking API is not reachable</h2>
        <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
          Start everything with{" "}
          <code className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-xs dark:bg-zinc-800">
            bun run dev
          </code>{" "}
          (the API listens on port 3001), then reload this page.
        </p>
      </Card>
    </main>
  );
}
