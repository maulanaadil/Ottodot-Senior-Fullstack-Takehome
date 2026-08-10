import { BookingStatus, PaymentStatus, prisma, type Student, type TrialClass } from "@repo/db";

export async function resetDb(): Promise<void> {
  await prisma.paymentAttempt.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.student.deleteMany();
  await prisma.trialClass.deleteMany();
  await prisma.parent.deleteMany();
}

let seq = 0;
const uid = (prefix: string) => `${prefix}-${++seq}`;

export async function createParentWithStudents(
  studentCount = 1,
): Promise<{ parentId: string; students: Student[] }> {
  const parentId = uid("parent");
  await prisma.parent.create({
    data: {
      id: parentId,
      name: `Parent ${parentId}`,
      email: `${parentId}@example.com`,
    },
  });
  const students: Student[] = [];
  for (let i = 0; i < studentCount; i++) {
    students.push(
      await prisma.student.create({
        data: {
          id: uid("student"),
          name: `Student ${seq}`,
          level: "P4",
          parentId,
        },
      }),
    );
  }
  return { parentId, students };
}

/** Creates a class and fills `confirmedCount` seats with filler students. */
export async function createClass(
  options: { capacity?: number; confirmedCount?: number } = {},
): Promise<TrialClass> {
  const { capacity = 4, confirmedCount = 0 } = options;
  const klass = await prisma.trialClass.create({
    data: {
      id: uid("class"),
      subject: "Science",
      title: `Test Class ${seq}`,
      startsAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      capacity,
      priceCents: 2000,
    },
  });
  for (let i = 0; i < confirmedCount; i++) {
    const { parentId, students } = await createParentWithStudents(1);
    await prisma.booking.create({
      data: {
        parentId,
        studentId: students[0]!.id,
        classId: klass.id,
        status: BookingStatus.confirmed,
        amountCents: klass.priceCents,
        confirmedAt: new Date(),
        payments: {
          create: {
            status: PaymentStatus.succeeded,
            amountCents: klass.priceCents,
            providerRef: uid("mock_ch"),
          },
        },
      },
    });
  }
  return klass;
}

export const confirmedCountOf = (classId: string) =>
  prisma.booking.count({
    where: { classId, status: BookingStatus.confirmed },
  });
