# End-to-End Test Flow

A scripted walkthrough of every edge case in the brief, in two forms: through
the **UI** (what the video shows) and through **curl** (proves the API
enforces everything itself — the UI is only convenience). Each step lists the
expected result.

**Setup — start from a clean, known state:**

```bash
bun run db:setup   # reset + seed
bun run dev        # web on :3000, API on :3001
```

Seeded starting point:

| Class                       | Confirmed | Meaning                                  |
| --------------------------- | --------- | ---------------------------------------- |
| Erupting Volcanoes          | 2/4       | seats available (+ Chloe payment_failed) |
| Fraction Frenzy             | 3/4       | exactly one seat left — the race class   |
| Journey to Space            | 4/4       | full                                     |
| Logic Puzzles               | 0/4       | empty                                    |

> Tip: `bun run demo` runs scenarios 2–5 below automatically and prints ✓/✗.
> The flow here is the manual version of the same checks.

Every step you run is also tracked in the API's structured log — keep it open
in a second terminal while you walk the flow:

```bash
tail -f apps/api/logs/api.log
```

Expect events like `booking_created`, `payment_declined`,
`booking_confirmed`, `duplicate_booking_rejected`, and — during scenario 5 —
exactly one `last_seat_race_lost` with `"refunded":true`.

---

## 1. Happy path — book, pay, appear on the roster

**UI:** On http://localhost:3000 stay signed in as **Aisha Rahman** → choose
**Zara** → pick **Erupting Volcanoes** (shows *2 seats left*) → **Book
trial** → on the booking page press **Pay S$20.00**.

- Expected: badge flips to **Confirmed**, payment history shows one
  `succeeded` attempt.
- Open **Roster (admin)**: Volcanoes is now **3/4** and lists Zara exactly
  once. Chloe (seeded `payment_failed`) is *not* listed.

---

## 2. Payment failure — never reaches the roster, retry works

**UI:** As **Dana Lee** → choose **Evan** → pick **Logic Puzzles** → book →
press **Simulate card declined**.

- Expected: badge shows **Payment failed**, history records a `failed`
  attempt with `card_declined`; admin roster for Logic Puzzles still shows
  **0/4**.

Press **Pay S$20.00** (retry).

- Expected: **Confirmed**; history now shows `failed` + `succeeded`; roster
  shows Evan.

---

## 3. Duplicate booking — same child, same class

**UI:** As **Aisha Rahman** → choose **Omar** (seeded as already confirmed) →
pick **Erupting Volcanoes** → **Book trial**.

- Expected: red error banner — *“Omar Rahman already has a confirmed seat in
  this class.”* No new booking is created.

**curl (the DB constraint, not the UI, is doing the work):**

```bash
curl -i -X POST http://localhost:3001/bookings \
  -H 'content-type: application/json' \
  -d '{"parentId":"parent-aisha","studentId":"student-omar","classId":"class-sci-volcanoes"}'
# Expected: HTTP 409  {"error":{"code":"ALREADY_CONFIRMED", ...}}
```

---

## 4. Full class

**UI:** **Journey to Space** renders greyed out with a **Full** seat meter and
cannot be selected.

**curl (bypassing the UI guard):**

```bash
curl -i -X POST http://localhost:3001/bookings \
  -H 'content-type: application/json' \
  -d '{"parentId":"parent-ben","studentId":"student-chloe","classId":"class-sci-space"}'
# Expected: HTTP 409  {"error":{"code":"CLASS_FULL", ...}}
```

---

## 5. The last-seat race (the brief's required scenario)

Fraction Frenzy has **3/4** confirmed — one seat left. Reset first if you
already ran scenario 5 or the demo: `bun run db:setup`.

### 5a. UI version — the brief's exact 4-step sequence

Two browser windows side by side:

1. **Window A** (User A): as **Dana Lee** → **Evan** → Fraction Frenzy
   (*1 seat left*) → **Book trial** → stop on the payment page.
2. **Window B** (User B): as **Dana Lee** → **Mia** → same class → book →
   reach the payment page. Both users now hold a `pending_payment` booking
   for the same last seat.
3. **Window B pays first** → Expected: **Confirmed**.
4. **Window A then pays** → Expected: **not** confirmed — the page shows
   **Cancelled** with *“The last seat was taken while this booking was being
   paid. Your payment has been refunded in full.”* and the payment history
   shows the attempt as `refunded`.

Admin roster: Fraction Frenzy is **4/4** — never 5.

### 5b. Concurrent version — two payments in the same instant

The UI version is sequential; this fires both payments truly in parallel so
the `SELECT ... FOR UPDATE` seat claim is what decides the winner:

```bash
json() { python3 -c 'import sys,json;print(json.load(sys.stdin)["id"])'; }

A=$(curl -s -X POST http://localhost:3001/bookings -H 'content-type: application/json' \
  -d '{"parentId":"parent-dana","studentId":"student-evan","classId":"class-math-fractions"}' | json)
B=$(curl -s -X POST http://localhost:3001/bookings -H 'content-type: application/json' \
  -d '{"parentId":"parent-dana","studentId":"student-mia","classId":"class-math-fractions"}' | json)

curl -s -X POST "http://localhost:3001/bookings/$A/payment" \
  -H 'content-type: application/json' -d '{"outcome":"success"}' -o /tmp/a.json &
curl -s -X POST "http://localhost:3001/bookings/$B/payment" \
  -H 'content-type: application/json' -d '{"outcome":"success"}' -o /tmp/b.json &
wait

grep -o '"kind":"[a-z_]*"' /tmp/a.json /tmp/b.json
curl -s http://localhost:3001/classes/class-math-fractions/roster | grep -o '"confirmedCount":[0-9]*'
```

- Expected: one file shows `"kind":"confirmed"`, the other
  `"kind":"class_full"` (with `"refunded":true` inside), and the roster shows
  `"confirmedCount":4`. Which booking wins is nondeterministic; the count
  never exceeds 4.

The same scenario runs automatically in
[`apps/api/tests/capacity-race.test.ts`](apps/api/tests/capacity-race.test.ts)
(plus a 5-payments-for-4-seats stampede and a double-pay-one-booking case):

```bash
bun run test
```

---

## 6. Admin removes a student from the roster

**UI:** Open **Roster (admin)**. Under **Erupting Volcanoes**, Omar Rahman is
confirmed. Click **Remove** on his row → the button arms → click **Remove &
refund**.

- Expected: the roster refreshes without Omar (Volcanoes drops to **1/4** on
  a fresh seed), the seat meter frees up, and the class becomes bookable
  again on the home page.
- Open Omar's booking (`http://localhost:3000/booking/booking-omar-volcanoes`):
  badge shows **Cancelled** with *“This booking was cancelled by the Ottodot
  team. Your payment has been refunded in full.”* and the payment history
  shows the attempt as `refunded`.
- Rebook Omar into Volcanoes from the home page — expected: it works (the
  cancelled row is revived, no duplicate is created).

**curl:**

```bash
curl -i -X POST http://localhost:3001/bookings/booking-omar-volcanoes/cancel
# Expected: HTTP 200  {"booking":{"status":"cancelled",
#   "cancellationReason":"removed_by_admin",...},"refunded":true}
```

- Only confirmed bookings can be removed — repeating the call returns
  `409 INVALID_STATE`.
- The log records `roster_removed_by_admin` with `"refunded":true`.

---

## 7. Booking status is inspectable at any time

```bash
curl -s http://localhost:3001/bookings/<id>        # status + full payment history
curl -s http://localhost:3001/classes/<id>/roster  # confirmed students only
```

Or open `http://localhost:3000/booking/<id>` — the page is server-rendered
from the database on every load, so it always reflects the true state.

---

## Wrap-up checklist

| Brief requirement                               | Covered by       |
| ----------------------------------------------- | ---------------- |
| Duplicate confirmed booking prevented           | Scenario 3       |
| Overbooking beyond 4 prevented                  | Scenarios 4, 5   |
| Payment failure never touches the roster        | Scenario 2       |
| Last-seat race → at most one confirmed          | Scenario 5a + 5b |
| Booking status shown after submission           | Scenarios 1, 7   |
| Admin roster                                    | Scenarios 1, 2   |
| Admin removes a student (refund + freed seat)   | Scenario 6       |

Reset everything back to the seeded state at any point with
`bun run db:setup`.
