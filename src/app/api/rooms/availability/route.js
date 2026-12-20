import { NextResponse } from "next/server";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { expireReservations } from "@/lib/reservations";

export async function GET() {
  await connection();
  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { error: "Live room availability is unavailable until the database is configured." },
      { status: 503 }
    );
  }

  try {
    await expireReservations();
    const availableRoomCount = await prisma.room.count({
      where: {
        operationalStatus: "ACTIVE",
        bedSpaces: { some: { status: "AVAILABLE" } },
      },
    });
    const response = NextResponse.json({ availableRoomCount });
    response.headers.set(
      "Cache-Control",
      "public, max-age=5, stale-while-revalidate=15"
    );
    return response;
  } catch (error) {
    console.error("Could not load live room availability count:", error);
    return NextResponse.json(
      { error: "Could not load live room availability." },
      { status: 503 }
    );
  }
}
