"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { ClassSummary, ParentSummary } from "@repo/db";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Card } from "@repo/ui/card";
import { SeatMeter } from "@repo/ui/seat-meter";

import { ApiRequestError, createBooking } from "../lib/api";
import { formatClassTime, formatPrice } from "../lib/format";

const stepLabel =
  "text-xs font-bold tracking-wider text-zinc-500 uppercase dark:text-zinc-400";

export function BookingFlow({
  parents,
  classes,
}: {
  parents: ParentSummary[];
  classes: ClassSummary[];
}) {
  const router = useRouter();
  const [parentId, setParentId] = useState(parents[0]?.id ?? "");
  const [studentId, setStudentId] = useState<string | null>(null);
  const [classId, setClassId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parent = parents.find((p) => p.id === parentId);
  const selectedClass = classes.find((c) => c.id === classId);

  async function submit() {
    if (!studentId || !classId) return;
    setSubmitting(true);
    setError(null);
    try {
      const booking = await createBooking({ parentId, studentId, classId });
      router.push(`/booking/${booking.id}`);
    } catch (err) {
      setError(
        err instanceof ApiRequestError
          ? err.message
          : "Something went wrong — please try again.",
      );
      setSubmitting(false);
      router.refresh(); // seat counts may have changed
    }
  }

  return (
    <div className="flex flex-col items-start gap-7">
      <section>
        <h1 className="text-2xl font-bold">Book a trial class</h1>
        <p className="mt-1 text-zinc-500 dark:text-zinc-400">
          Pick your child and an available class — you’ll complete payment on
          the next step.
        </p>
      </section>

      <section className="flex w-full flex-col gap-2.5">
        <label className={stepLabel} htmlFor="parent-select">
          Signed in as (demo)
        </label>
        <select
          id="parent-select"
          className="max-w-sm rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          value={parentId}
          onChange={(e) => {
            setParentId(e.target.value);
            setStudentId(null);
          }}
        >
          {parents.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} — {p.email}
            </option>
          ))}
        </select>
      </section>

      <section className="flex w-full flex-col gap-2.5">
        <h2 className={stepLabel}>1. Choose a child</h2>
        <div className="grid w-full grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-3.5">
          {parent?.students.map((s) => (
            <Card
              key={s.id}
              selected={studentId === s.id}
              className="flex cursor-pointer flex-col gap-1"
              onClick={() => setStudentId(s.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === "Enter" && setStudentId(s.id)}
            >
              <strong>{s.name}</strong>
              <span className="text-sm text-zinc-500 dark:text-zinc-400">
                {s.level}
              </span>
            </Card>
          ))}
        </div>
      </section>

      <section className="flex w-full flex-col gap-2.5">
        <h2 className={stepLabel}>2. Pick a trial class</h2>
        <div className="grid w-full grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-3.5">
          {classes.map((c) => {
            const full = c.seatsLeft === 0;
            return (
              <Card
                key={c.id}
                selected={classId === c.id}
                className={
                  full
                    ? "flex cursor-not-allowed flex-col gap-1.5 opacity-55"
                    : "flex cursor-pointer flex-col gap-1.5"
                }
                onClick={() => !full && setClassId(c.id)}
                role="button"
                tabIndex={full ? -1 : 0}
                aria-disabled={full}
                onKeyDown={(e) => e.key === "Enter" && !full && setClassId(c.id)}
              >
                <div className="flex items-center justify-between">
                  <Badge tone={c.subject === "Science" ? "info" : "warning"}>
                    {c.subject}
                  </Badge>
                  <span className="text-sm font-bold">
                    {formatPrice(c.priceCents)}
                  </span>
                </div>
                <strong>{c.title}</strong>
                <span className="text-sm text-zinc-500 dark:text-zinc-400">
                  {formatClassTime(c.startsAt)}
                </span>
                <SeatMeter taken={c.confirmedCount} capacity={c.capacity} />
              </Card>
            );
          })}
        </div>
      </section>

      {error && (
        <p
          role="alert"
          className="w-full rounded-lg bg-red-100 px-4 py-3 text-sm font-semibold text-red-700 dark:bg-red-950 dark:text-red-300"
        >
          {error}
        </p>
      )}

      <Button disabled={!studentId || !classId || submitting} onClick={submit}>
        {submitting
          ? "Booking…"
          : selectedClass
            ? `Book trial · ${formatPrice(selectedClass.priceCents)}`
            : "Book trial"}
      </Button>
    </div>
  );
}
