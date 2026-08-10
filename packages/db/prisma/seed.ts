/**
 * Synthetic dataset covering every edge case in the brief:
 *  - a class with available seats           (Erupting Volcanoes: 2/4 confirmed)
 *  - a class with exactly 3 confirmed       (Fraction Frenzy — the last-seat race class)
 *  - a full class                           (Journey to Space: 4/4)
 *  - a payment-failure booking              (Chloe on Volcanoes, not on roster)
 *  - a confirmed booking to trigger the     (Omar on Volcanoes — rebook him to
 *    duplicate-booking rejection             see ALREADY_CONFIRMED)
 *
 * IDs are human-readable on purpose so curl commands and the demo script read
 * well. Re-running the seed is safe: it wipes and rebuilds.
 */
import { BookingStatus, PaymentStatus, prisma } from "../src";

const DAY_MS = 24 * 60 * 60 * 1000;
const inDays = (days: number, hourUtc = 9) => {
  const d = new Date(Date.now() + days * DAY_MS);
  d.setUTCHours(hourUtc, 0, 0, 0);
  return d;
};

async function main() {
  await prisma.paymentAttempt.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.student.deleteMany();
  await prisma.trialClass.deleteMany();
  await prisma.parent.deleteMany();

  await prisma.parent.createMany({
    data: [
      { id: "parent-aisha", name: "Aisha Rahman", email: "aisha@example.com" },
      { id: "parent-ben", name: "Ben Tan", email: "ben@example.com" },
      { id: "parent-dana", name: "Dana Lee", email: "dana@example.com" },
      { id: "parent-farah", name: "Farah Iskandar", email: "farah@example.com" },
      { id: "parent-gavin", name: "Gavin Ong", email: "gavin@example.com" },
    ],
  });

  await prisma.student.createMany({
    data: [
      { id: "student-omar", name: "Omar Rahman", level: "P3", parentId: "parent-aisha" },
      { id: "student-zara", name: "Zara Rahman", level: "P5", parentId: "parent-aisha" },
      { id: "student-chloe", name: "Chloe Tan", level: "P4", parentId: "parent-ben" },
      { id: "student-evan", name: "Evan Lee", level: "P3", parentId: "parent-dana" },
      { id: "student-mia", name: "Mia Lee", level: "P5", parentId: "parent-dana" },
      { id: "student-hana", name: "Hana Iskandar", level: "P4", parentId: "parent-farah" },
      { id: "student-imran", name: "Imran Iskandar", level: "P3", parentId: "parent-farah" },
      { id: "student-jade", name: "Jade Ong", level: "P4", parentId: "parent-gavin" },
      { id: "student-kyle", name: "Kyle Ong", level: "P5", parentId: "parent-gavin" },
    ],
  });

  await prisma.trialClass.createMany({
    data: [
      {
        id: "class-sci-volcanoes",
        subject: "Science",
        title: "Erupting Volcanoes (P3–P4)",
        startsAt: inDays(3),
        capacity: 4,
        priceCents: 2000,
      },
      {
        id: "class-math-fractions",
        subject: "Math",
        title: "Fraction Frenzy (P4–P5)",
        startsAt: inDays(4),
        capacity: 4,
        priceCents: 2000,
      },
      {
        id: "class-sci-space",
        subject: "Science",
        title: "Journey to Space (P3–P5)",
        startsAt: inDays(5),
        capacity: 4,
        priceCents: 2000,
      },
      {
        id: "class-math-logic",
        subject: "Math",
        title: "Logic Puzzles (P3–P4)",
        startsAt: inDays(6),
        capacity: 4,
        priceCents: 2000,
      },
    ],
  });

  const confirmed = async (
    id: string,
    parentId: string,
    studentId: string,
    classId: string,
  ) => {
    await prisma.booking.create({
      data: {
        id,
        parentId,
        studentId,
        classId,
        status: BookingStatus.confirmed,
        amountCents: 2000,
        confirmedAt: new Date(),
        payments: {
          create: {
            status: PaymentStatus.succeeded,
            amountCents: 2000,
            providerRef: `mock_${id}`,
          },
        },
      },
    });
  };

  // Erupting Volcanoes: 2/4 confirmed + one payment_failed (not on roster)
  await confirmed("booking-omar-volcanoes", "parent-aisha", "student-omar", "class-sci-volcanoes");
  await confirmed("booking-hana-volcanoes", "parent-farah", "student-hana", "class-sci-volcanoes");
  await prisma.booking.create({
    data: {
      id: "booking-chloe-volcanoes",
      parentId: "parent-ben",
      studentId: "student-chloe",
      classId: "class-sci-volcanoes",
      status: BookingStatus.payment_failed,
      amountCents: 2000,
      payments: {
        create: {
          status: PaymentStatus.failed,
          amountCents: 2000,
          providerRef: "mock_booking-chloe-volcanoes",
          failureReason: "card_declined",
        },
      },
    },
  });

  // Fraction Frenzy: exactly 3/4 confirmed — one seat left for the race demo
  await confirmed("booking-imran-fractions", "parent-farah", "student-imran", "class-math-fractions");
  await confirmed("booking-jade-fractions", "parent-gavin", "student-jade", "class-math-fractions");
  await confirmed("booking-kyle-fractions", "parent-gavin", "student-kyle", "class-math-fractions");

  // Journey to Space: full at 4/4
  await confirmed("booking-hana-space", "parent-farah", "student-hana", "class-sci-space");
  await confirmed("booking-imran-space", "parent-farah", "student-imran", "class-sci-space");
  await confirmed("booking-jade-space", "parent-gavin", "student-jade", "class-sci-space");
  await confirmed("booking-kyle-space", "parent-gavin", "student-kyle", "class-sci-space");

  const classes = await prisma.trialClass.findMany({
    include: { bookings: { where: { status: BookingStatus.confirmed } } },
    orderBy: { startsAt: "asc" },
  });
  console.log("Seeded trial classes:");
  for (const c of classes) {
    console.log(
      `  ${c.id.padEnd(22)} ${String(c.bookings.length)}/${c.capacity} confirmed`,
    );
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err) => {
    console.error(err);
    await prisma.$disconnect();
    process.exit(1);
  });
