"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { BookingDetail } from "@repo/db";
import { Button } from "@repo/ui/button";
import { Card } from "@repo/ui/card";

import { ApiRequestError, payBooking } from "../../../lib/api";
import { formatPrice } from "../../../lib/format";

/**
 * Mock checkout: the buttons choose the payment outcome a real gateway would
 * return. After the API settles the attempt, refresh the server-rendered
 * status so what you see is exactly what the database holds.
 */
export function PaymentPanel({ booking }: { booking: BookingDetail }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function pay(outcome: "success" | "declined") {
    setBusy(true);
    setNotice(null);
    try {
      await payBooking(booking.id, outcome);
    } catch (err) {
      setNotice(
        err instanceof ApiRequestError
          ? err.message
          : "Something went wrong — please try again.",
      );
    } finally {
      router.refresh();
      setBusy(false);
    }
  }

  return (
    <Card className="flex flex-col gap-3">
      <div>
        <strong>Complete payment</strong>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Mock payment — pick the outcome the card gateway would return.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button disabled={busy} onClick={() => pay("success")}>
          {busy ? "Processing…" : `Pay ${formatPrice(booking.amountCents)}`}
        </Button>
        <Button variant="danger" disabled={busy} onClick={() => pay("declined")}>
          Simulate card declined
        </Button>
      </div>
      {booking.status === "payment_failed" && !busy && (
        <p className="text-sm font-semibold text-red-700 dark:text-red-400">
          Your last payment was declined — you can retry above.
        </p>
      )}
      {notice && (
        <p
          role="alert"
          className="text-sm font-semibold text-red-700 dark:text-red-400"
        >
          {notice}
        </p>
      )}
    </Card>
  );
}
