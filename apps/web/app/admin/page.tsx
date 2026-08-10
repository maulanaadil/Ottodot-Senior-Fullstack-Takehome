import { Card } from "@repo/ui/card";
import { SeatMeter } from "@repo/ui/seat-meter";

import { RemoveSeatButton } from "./remove-seat-button";
import { ApiOffline } from "../api-offline";
import { getClasses, getRoster } from "../../lib/api";
import { formatClassTime } from "../../lib/format";

export const metadata = { title: "Roster · Ottodot Trial Booking" };

/**
 * Teacher/admin view: confirmed students per class. Unauthenticated for the
 * demo — see the README's scope notes.
 */
export default async function AdminPage() {
  try {
    const classes = await getClasses();
    const rosters = await Promise.all(classes.map((c) => getRoster(c.id)));

    return (
      <main className="mx-auto flex max-w-4xl flex-col gap-5 px-6 py-8 pb-16">
        <div>
          <h1 className="text-2xl font-bold">Class rosters</h1>
          <p className="mt-1 text-zinc-500 dark:text-zinc-400">
            Confirmed students only — pending and failed payments never appear
            here. Removing a student refunds their payment and frees the seat.
          </p>
        </div>

        {rosters.map(({ class: klass, roster, pendingPaymentCount }) => (
          <Card key={klass.id} className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <strong className="text-lg">{klass.title}</strong>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  {formatClassTime(klass.startsAt)}
                </p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <SeatMeter taken={klass.confirmedCount} capacity={klass.capacity} />
                {pendingPaymentCount > 0 && (
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">
                    +{pendingPaymentCount} pending payment
                  </span>
                )}
              </div>
            </div>

            {roster.length === 0 ? (
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                No confirmed students yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-zinc-200 text-left text-xs tracking-wider text-zinc-500 uppercase dark:border-zinc-700 dark:text-zinc-400">
                      <th className="py-2 pr-4 font-semibold">Student</th>
                      <th className="py-2 pr-4 font-semibold">Level</th>
                      <th className="py-2 pr-4 font-semibold">Parent</th>
                      <th className="py-2 pr-4 font-semibold">Contact</th>
                      <th className="py-2 text-right font-semibold">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {roster.map((entry) => (
                      <tr
                        key={entry.bookingId}
                        className="border-b border-zinc-100 last:border-0 dark:border-zinc-800"
                      >
                        <td className="py-2 pr-4 font-semibold">
                          {entry.studentName}
                        </td>
                        <td className="py-2 pr-4">{entry.studentLevel}</td>
                        <td className="py-2 pr-4">{entry.parentName}</td>
                        <td className="py-2 pr-4 text-zinc-500 dark:text-zinc-400">
                          {entry.parentEmail}
                        </td>
                        <td className="py-1.5 text-right">
                          <RemoveSeatButton
                            bookingId={entry.bookingId}
                            studentName={entry.studentName}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        ))}
      </main>
    );
  } catch {
    return <ApiOffline />;
  }
}
