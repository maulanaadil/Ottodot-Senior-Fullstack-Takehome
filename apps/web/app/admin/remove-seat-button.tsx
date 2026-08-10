"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@repo/ui/button";

import { ApiRequestError, removeFromRoster } from "../../lib/api";

/**
 * Two-step remove: first click arms, second click removes (refunds the
 * parent and frees the seat), then refreshes the server-rendered roster.
 */
export function RemoveSeatButton({
  bookingId,
  studentName,
}: {
  bookingId: string;
  studentName: string;
}) {
  const router = useRouter();
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await removeFromRoster(bookingId);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof ApiRequestError ? err.message : "Removal failed.",
      );
      setBusy(false);
      setArmed(false);
      router.refresh(); // the roster may have changed underneath us
    }
  }

  if (!armed) {
    return (
      <span className="flex flex-col items-end gap-1">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setArmed(true)}
          aria-label={`Remove ${studentName} from the roster`}
        >
          Remove
        </Button>
        {error && (
          <span role="alert" className="text-xs text-red-700 dark:text-red-400">
            {error}
          </span>
        )}
      </span>
    );
  }

  return (
    <span className="flex items-center justify-end gap-1.5">
      <Button size="sm" variant="danger" disabled={busy} onClick={remove}>
        {busy ? "Removing…" : "Remove & refund"}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={busy}
        onClick={() => setArmed(false)}
      >
        Keep
      </Button>
    </span>
  );
}
