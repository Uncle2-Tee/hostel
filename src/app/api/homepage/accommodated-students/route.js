import { NextResponse } from "next/server";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";

const activePaidStudentWhere = {
  status: "ACTIVE",
  student: { isNot: null },
  bookings: {
    some: {
      status: "CONFIRMED",
      allocation: { is: { status: "ACTIVE" } },
      payments: { some: { status: "PAID" } },
    },
  },
};

function getInitials(firstName, lastName) {
  const firstInitial = Array.from(firstName.trim())[0] ?? "";
  const lastInitial = Array.from(lastName.trim())[0] ?? "";
  return `${firstInitial}${lastInitial}`.toLocaleUpperCase();
}

export async function GET() {
  await connection();
  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { error: "Accommodation details are temporarily unavailable." },
      { status: 503 }
    );
  }

  try {
    const [studentCount, consentingStudents] = await Promise.all([
      prisma.user.count({ where: activePaidStudentWhere }),
      prisma.user.findMany({
        where: {
          ...activePaidStudentWhere,
          publicInitialsConsent: true,
        },
        select: { firstName: true, lastName: true },
        orderBy: { createdAt: "desc" },
        take: 3,
      }),
    ]);

    return NextResponse.json(
      {
        studentCount,
        initials: consentingStudents.map(({ firstName, lastName }) =>
          getInitials(firstName, lastName)
        ),
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("Could not load accommodated student summary:", error);
    return NextResponse.json(
      { error: "Accommodation details are temporarily unavailable." },
      { status: 503 }
    );
  }
}
