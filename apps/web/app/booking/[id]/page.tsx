import Link from "next/link";
import { notFound } from "next/navigation";

import type { BookingDetail } from "@repo/db";
import { Badge, type BadgeTone } from "@repo/ui/badge";
import { Card } from "@repo/ui/card";

import { PaymentPanel } from "./payment-panel";
import { ApiOffline } from "../../api-offline";
import { ApiRequestError, getBooking } from "../../../lib/api";
import { formatClassTime, formatPrice } from "../../../lib/format";

const statusDisplay: Record<
  BookingDetail["status"],
  { label: string; tone: BadgeTone }
> = {
  pending_payment: { label: "Pending payment", tone: "warning" },
  confirmed: { label: "Confirmed", tone: "success" },
  payment_failed: { label: "Payment failed", tone: "danger" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export default async function BookingPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let booking: BookingDetail;
  try {
    booking = await getBooking(id);
  } catch (err) {
    if (err instanceof ApiRequestError && err.status === 404) notFound();
    return <ApiOffline />;
  }

  const status = statusDisplay[booking.status];
  const payable =
    booking.status === "pending_payment" || booking.status === "payment_failed";
  const lostSeat =
    booking.status === "cancelled" &&
    booking.cancellationReason === "seat_unavailable";
  const removedByAdmin =
    booking.status === "cancelled" &&
    booking.cancellationReason === "removed_by_admin";

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-5 px-6 py-8 pb-16">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Your trial booking</h1>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>

      <Card className="flex flex-col gap-1.5">
        <strong className="text-lg">{booking.class.title}</strong>
        <span className="text-sm text-zinc-500 dark:text-zinc-400">
          {formatClassTime(booking.class.startsAt)} · for{" "}
          <strong className="text-zinc-700 dark:text-zinc-200">
            {booking.student.name}
          </strong>{" "}
          ({booking.student.level})
        </span>
        <span className="text-sm text-zinc-500 dark:text-zinc-400">
          Amount: {formatPrice(booking.amountCents)}
        </span>
      </Card>

      {booking.status === "confirmed" && (
        <p className="rounded-lg bg-green-100 px-4 py-3 text-sm font-semibold text-green-800 dark:bg-green-950 dark:text-green-300">
          Seat confirmed — {booking.student.name} is on the class roster. See
          you in class!
        </p>
      )}

      {lostSeat && (
        <div className="rounded-lg bg-amber-100 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          <p className="font-semibold">
            The last seat was taken while this booking was being paid.
          </p>
          <p className="mt-1">
            {booking.payments.some((p) => p.status === "refunded")
              ? "Your payment has been refunded in full. "
              : "You were not charged. "}
            <Link href="/" className="font-semibold underline">
              Choose another class →
            </Link>
          </p>
        </div>
      )}

      {removedByAdmin && (
        <div className="rounded-lg bg-amber-100 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          <p className="font-semibold">
            This booking was cancelled by the Ottodot team.
          </p>
          <p className="mt-1">
            {booking.payments.some((p) => p.status === "refunded")
              ? "Your payment has been refunded in full. "
              : ""}
            You can book the same class again or{" "}
            <Link href="/" className="font-semibold underline">
              choose another class →
            </Link>
          </p>
        </div>
      )}

      {payable && <PaymentPanel booking={booking} />}

      {booking.payments.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <h2 className="text-xs font-bold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
            Payment history
          </h2>
          {booking.payments.map((p) => (
            <Card
              key={p.id}
              className="flex items-center justify-between px-4 py-3 text-sm"
            >
              <span className="flex items-center gap-3">
                <Badge
                  tone={
                    p.status === "succeeded"
                      ? "success"
                      : p.status === "refunded"
                        ? "info"
                        : "danger"
                  }
                >
                  {p.status}
                </Badge>
                <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                  {p.providerRef}
                </span>
                {p.failureReason && (
                  <span className="text-zinc-500 dark:text-zinc-400">
                    {p.failureReason}
                  </span>
                )}
              </span>
              <span className="font-semibold">
                {formatPrice(p.amountCents)}
              </span>
            </Card>
          ))}
        </section>
      )}
    </main>
  );
}
