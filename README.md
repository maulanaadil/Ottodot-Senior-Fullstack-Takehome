# Ottodot — Trial Booking

A small, correctness-first slice of a trial booking system: a parent books and
pays for a trial class (capped at **4 confirmed students**), and an admin sees
an accurate roster — with duplicate bookings, payment failures, and the
last-seat race handled at the database level, not just in the UI.

## How to run

Prerequisites: [Bun](https://bun.sh) ≥ 1.1, Node ≥ 18, and a local Postgres on
`localhost:5432` (any instance works; a Docker one is fine). Credentials live
in [`packages/db/.env`](packages/db/.env) — adjust if yours differ:

```
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/ottodot_trial"
```

Create the two databases if they don't exist (`ottodot_trial` for the demo,
`ottodot_trial_test` for the test suite):

```bash
createdb ottodot_trial && createdb ottodot_trial_test
# or inside a Docker container:
# docker exec <container> psql -U postgres -c "CREATE DATABASE ottodot_trial"
# docker exec <container> psql -U postgres -c "CREATE DATABASE ottodot_trial_test"
```

Then:

```bash
bun install
bun run db:setup   # prisma generate + schema push + seed
bun run dev        # web on :3000, API on :3001
```

- **Parent flow** — http://localhost:3000 (pick a parent, child, class → pay)
- **Admin roster** — http://localhost:3000/admin
- **API** — http://localhost:3001 (`/classes`, `/bookings`, `/classes/:id/roster`)

Verification:

```bash
bun run test   # 29 integration tests against a real Postgres (ottodot_trial_test)
bun run demo   # scripted walkthrough of every edge case, printed as ✓/✗
```

For a manual end-to-end walkthrough (UI + curl, with expected results per
step), see [E2E_TESTING.md](E2E_TESTING.md).

Re-running `bun run db:setup` (or `bun run demo`) resets the demo data.

## What I built

- `packages/db` — Prisma schema, seed data, and shared DTO types
  (`@repo/db`). The web app imports these types type-only, so no server code
  reaches the browser.
- `apps/api` — Node.js + Hono + TypeScript API owning all booking logic
  (`src/services/booking-service.ts` is the heart), with a mock payment
  gateway and the vitest suite.
- `apps/web` — Next.js booking flow, booking status page, and admin roster
  (with remove-from-seat + automatic refund), styled with Tailwind using
  shared components from `packages/ui` (Button, Card, Badge, SeatMeter).

**Time spent:** ~4 hours, AI-assisted (see [AI_USAGE.md](AI_USAGE.md)).

## Data model

`parents → students`, `trial_classes`, `bookings`, `payment_attempts`
([schema](packages/db/prisma/schema.prisma)). Two deliberate choices:

1. **`bookings` has `UNIQUE (student_id, class_id)`** — one booking row per
   child per class, *ever*. A retry after a failed payment revives the same
   row instead of inserting a sibling. Duplicate confirmed bookings are
   therefore impossible by construction, no matter what the application does.
2. **No `seats_taken` counter on `trial_classes`.** Confirmed seats are
   always counted from `bookings` inside the claiming transaction — a counter
   is a second copy of the truth that can drift.

Booking status state machine:

```mermaid
stateDiagram-v2
    [*] --> pending_payment: parent submits booking
    pending_payment --> confirmed: payment ok + seat claimed
    pending_payment --> payment_failed: card declined
    payment_failed --> confirmed: retry ok + seat claimed
    payment_failed --> pending_payment: re-submitted from the booking form
    pending_payment --> cancelled: class full (seat_unavailable)
    payment_failed --> cancelled: class full (seat_unavailable)
    confirmed --> cancelled: admin removes from roster (refunded)
    cancelled --> pending_payment: rebook (row revived)
```

## API

| Method | Path                    | Purpose                                      |
| ------ | ----------------------- | -------------------------------------------- |
| GET    | `/parents`              | Parents + children (stands in for auth)      |
| GET    | `/classes`              | Classes with live `confirmedCount`/`seatsLeft` |
| GET    | `/classes/:id/roster`   | Confirmed roster for admins/teachers         |
| POST   | `/bookings`             | Create/revive a `pending_payment` booking    |
| GET    | `/bookings/:id`         | Booking status + payment history             |
| POST   | `/bookings/:id/payment` | Mock payment (`{"outcome":"success"\|"declined"}`) |
| POST   | `/bookings/:id/cancel`  | Admin: remove a confirmed student (refund + free the seat) |

Errors are `{ error: { code, message } }` with meaningful statuses
(`409 ALREADY_CONFIRMED`, `409 CLASS_FULL`, `402` on decline, `422` validation).

## The last-seat race

**Scenario:** 3/4 confirmed. A and B both hold a `pending_payment` booking
for the last seat. B pays first and confirms; A then completes payment.

**Approach — enforce at confirm time, inside one transaction**
(`confirmSeat` in [booking-service.ts](apps/api/src/services/booking-service.ts)):

```
BEGIN;
SELECT id FROM trial_classes WHERE id = $1 FOR UPDATE;  -- serialize per class
count confirmed bookings; if >= capacity → abort (seat unavailable)
UPDATE bookings SET status='confirmed' WHERE id=$2 AND status IN (payable);
COMMIT;
```

The `FOR UPDATE` row lock means only one confirmation per class can be in
flight; the loser's recount sees the winner's committed row and aborts. A's
outcome: their charge is **refunded**, the booking becomes
`cancelled (seat_unavailable)`, and the UI explains it and offers other
classes. Two cheap best-effort checks sit in front (class list shows
`seatsLeft`; `payBooking` re-checks before charging so most losers are never
charged) — but the transaction is the only check that *enforces*.

**Why this approach**

- The invariant lives in one place, in the database, so it holds across many
  API instances — app-level mutexes or "check then insert" do not.
- No seat-hold TTLs, no background reaper job, no seats leaked by abandoned
  checkouts: unpaid bookings never consume a seat.
- It is straightforward to test: fire N concurrent payments, assert exactly
  `capacity` confirmed (see [capacity-race.test.ts](apps/api/tests/capacity-race.test.ts)).

**Tradeoffs accepted**

- A user can pay and still lose the seat (charge → refund). Real checkout
  flows avoid this with authorize-then-capture: authorize the card, claim the
  seat, capture only on success. The mock gateway keeps that out of scope;
  the refund path exercises the same invariant.
- The charge happens *outside* the lock (holding a row lock across an
  external payment call would stall every booking for that class), which is
  exactly what creates the refund window above.
- Per-class lock serializes confirmations for one class — irrelevant at 4
  seats per class.

## How each edge case is handled

- **Duplicate booking** — DB unique constraint + status policy: `confirmed` →
  `409 ALREADY_CONFIRMED`; `pending_payment` → same booking returned
  (idempotent resubmit); `failed/cancelled` → row revived for retry. A
  concurrent double-submit hits the constraint (`P2002`) and is folded into
  the same policy.
- **Payment failure** — booking → `payment_failed`, attempt recorded with the
  failure reason, roster untouched (roster queries filter `status =
  'confirmed'`, so a wrong status can never leak in). Retry allowed.
- **Double-paying one booking** (double-click / two tabs) — the guarded
  `UPDATE ... WHERE status IN (payable)` inside the transaction confirms only
  once; the duplicate charge is refunded.
- **Overbooking** — impossible past the `FOR UPDATE` + recount transaction;
  the test suite includes a 5-payments-for-4-seats stampede.

## Which checks live where

| Layer          | Checks                                                                     | Nature        |
| -------------- | -------------------------------------------------------------------------- | ------------- |
| UI             | Disable full classes, disable double-submit, show seat counts               | Convenience   |
| Backend        | Validation, status transitions, pre-charge availability, refund-on-lost-race | Policy        |
| Database       | Unique `(student_id, class_id)`, FKs, the locked seat-claim transaction     | **Invariant** |
| Background job | *None needed in this design.* (With payment webhooks: reconcile stuck `pending_payment` bookings against the provider.) | Reconciliation |

## Assumptions

- Payment is synchronous request/response (mock). Real gateways confirm via
  webhook — same `confirmSeat` transaction, driven by the webhook handler.
- "Choose a parent" dropdown stands in for auth; the roster page is open. In
  production both sit behind sessions/roles.
- One currency (SGD), one price per class, capacity fixed at 4 by default
  (column supports other values).
- Cancelled-by-lost-race bookings may be rebooked; refunds are instant in the
  mock.

## What I deliberately cut

Auth/roles, real payment provider + webhooks + idempotency keys,
seat-hold TTLs, waitlists, cancellation by parents, emails, further admin
mutations (only remove-from-roster is implemented), pagination — all noted
rather than half-built, to spend the time on the correctness core.

## What I'd monitor after release

The API writes structured NDJSON logs to `apps/api/logs/api.log` (mirrored to
the console in dev; `LOG_DIR` overrides the location): every HTTP request
plus the domain events `booking_created`, `booking_confirmed`,
`payment_declined`, `last_seat_race_lost`, `seat_unavailable_before_charge`,
`duplicate_booking_rejected`, `duplicate_payment_refunded`,
`roster_removed_by_admin`, and `unhandled_error`. The metrics below map
directly onto those events, e.g.:

```bash
grep last_seat_race_lost apps/api/logs/api.log | wc -l
```

- **The invariant**: alert if any class ever has `count(confirmed) > capacity`
  (a scheduled SQL check — should never fire).
- Refund-after-lost-race rate (high = seat contention; consider holds or
  waitlists) and payment failure rate.
- `pending_payment` bookings older than ~30 min (stuck checkouts /
  webhook gaps), p95 of the payment endpoint, and lock-wait time on
  `trial_classes`.

## What I'd do next with more time

1. Authorize-then-capture payment flow to close the refund window.
2. Real gateway integration with webhooks + idempotency keys on
   `payment_attempts` (the table already stores `provider_ref`).
3. Auth (parent sessions, admin roles) and rate limiting.
4. Prisma migrations instead of `db push` (deploy history), CI running the
   suite against a disposable Postgres.
5. Waitlist for full classes; parent-initiated cancellation freeing a seat.
