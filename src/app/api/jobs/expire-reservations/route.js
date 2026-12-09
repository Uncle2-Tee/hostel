import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { expireReservations } from "@/lib/reservations";

export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const expectedBuffer = Buffer.from(secret ?? "");
  const providedBuffer = Buffer.from(provided);
  if (
    !secret ||
    expectedBuffer.length !== providedBuffer.length ||
    !timingSafeEqual(expectedBuffer, providedBuffer)
  ) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
  }

  try {
    const expiredCount = await expireReservations();
    return NextResponse.json({ expired: expiredCount });
  } catch (error) {
    console.error("Reservation expiration job failed:", error);
    return NextResponse.json({ error: "Could not expire reservations." }, { status: 503 });
  }
}
