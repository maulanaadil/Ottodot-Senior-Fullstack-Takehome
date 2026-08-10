# AI Usage

## Which AI tools I used

Claude Code (Anthropic's CLI agent, Fable 5 model) as a pair programmer for
the whole exercise, steered interactively.

## What I used AI for

- Scaffolding the monorepo packages (`packages/db`, `apps/api`) on top of the
  Turborepo starter and wiring turbo tasks.
- Drafting the Prisma schema, booking service, routes, and the first version
  of the test suite, which I then reviewed and steered (see below).
- The Next.js UI (booking flow, status page, roster) and Tailwind styling.
- Writing the seed data and the `bun run demo` verification script.

## One place where AI helped me move faster

The concurrency test suite. Writing
`Promise.all`-based race tests (last-seat race, a 5-payments-for-4-seats
stampede, double-paying a single booking) with proper fixtures and a
dedicated test database is fiddly work that AI produced in minutes; all I had
to do was review the assertions and tighten a few of them. That freed most of
the timebox for design decisions instead of test plumbing.

## One place where I disagreed with / corrected AI output

Two concrete corrections:

1. **Database choice and the locking strategy.** The AI initially set the
   project up on SQLite for zero-setup, which forced workarounds for the
   race condition: SQLite has no `SELECT ... FOR UPDATE`, so it emulated a
   per-class lock with a dummy `seat_version` counter update plus
   `connection_limit=1` to serialize transactions client-side. I rejected
   that: I already run Postgres locally, and a client-side-serialized test
   proves much less about concurrent correctness. We switched to Postgres,
   deleted the counter hack, and used a real `FOR UPDATE` row lock — the
   race tests now exercise genuinely parallel transactions.
2. **Destructive database commands.** The AI's first setup script used
   `prisma db push --force-reset` (and the same in the test bootstrap).
   That's a data-wiping flag baked into scripts a reviewer will run. It was
   replaced with a non-destructive `db push`, with per-test cleanup handling
   data instead.

I also switched the styling approach mid-way (CSS modules → Tailwind) and had
the AI redo the UI layer to match.

## What I would change about my AI workflow next time

Lock the architectural decisions (database, locking primitive, styling
stack) in a short design conversation *before* letting the AI scaffold.
Both corrections above caused a mid-flight rewrite that a five-minute
upfront decision would have avoided. AI is fastest when the constraints are
fixed; steering after code exists costs more than steering before.

## How I verified the final implementation

- `bun run test` — 24 integration tests against a real Postgres test
  database, including the last-seat race, an overbooking stampede,
  double-pay refund, duplicate collapse, and payment-failure paths.
- `bun run demo` — scripted end-to-end walkthrough of every edge case in the
  brief against the seeded dev database, asserting outcomes (✓/✗).
- Manual verification over HTTP (`curl`) of the full flow: create → decline
  → retry → confirm → duplicate rejected (409) → roster shows the child once.
- Clicked through the UI for the same flow, including the last-seat loss
  message and the admin roster.
- `bun run check-types`, `bun run lint`, and a production `next build` all
  pass clean.
