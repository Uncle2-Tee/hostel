import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { error: "Booking is unavailable until the database is configured." },
      { status: 503 }
    );
  }

  try {
    const periods = await prisma.accommodationPeriod.findMany({
      where: { status: "ACTIVE", endsAt: { gt: new Date() } },
      select: { id: true, name: true, startsAt: true, endsAt: true },
      orderBy: { startsAt: "asc" },
    });
    return NextResponse.json({ periods });
  } catch (error) {
    console.error("Could not load accommodation periods:", error);
    return NextResponse.json(
      { error: "Could not load accommodation periods." },
      { status: 503 }
    );
  }
}
