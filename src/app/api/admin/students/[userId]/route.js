import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin";
import { prisma } from "@/lib/prisma";

export async function GET(_request, { params }) {
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: "Student records are unavailable until the database is configured." }, { status: 503 });
  }

  try {
    const admin = await getAdminContext();
    if (!admin.user) return NextResponse.json({ error: "Sign in to access student records." }, { status: 401 });
    if (!admin.organizationId) {
      return NextResponse.json({ error: "You do not have administrator access." }, { status: 403 });
    }

    const { userId } = await params;
    if (typeof userId !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(userId)) {
      return NextResponse.json({ error: "Choose a valid student account." }, { status: 400 });
    }

    const student = await prisma.user.findFirst({
      where: { id: userId, student: { isNot: null } },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        bookings: {
          where: { organizationId: admin.organizationId },
          select: {
            id: true,
            reference: true,
            status: true,
            amountMinor: true,
            createdAt: true,
            bedSpace: { select: { code: true, room: { select: { number: true } } } },
            period: { select: { name: true } },
          },
          orderBy: { createdAt: "desc" },
        },
      },
    });
    if (!student) return NextResponse.json({ error: "Student account not found." }, { status: 404 });

    return NextResponse.json(
      { student },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Could not load student booking history:", error);
    return NextResponse.json({ error: "Could not load student booking history." }, { status: 503 });
  }
}
