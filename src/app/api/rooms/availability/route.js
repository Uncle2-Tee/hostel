import { NextResponse } from "next/server";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";

function getAvailabilityErrorMessage(error) {
  const errorCode =
    typeof error?.code === "string"
      ? error.code
      : typeof error?.name === "string"
        ? error.name
        : "unknown";
  const diagnostic =
    process.env.NODE_ENV === "development" ? ` (${errorCode})` : "";
  return `Could not load live room availability.${diagnostic}`;
}

export async function GET() {
  await connection();
  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { error: "Live room availability is unavailable until the database is configured." },
      { status: 503 }
    );
  }

  try {
    const now = new Date();
    const availableRoomCount = await prisma.room.count({
      where: {
        operationalStatus: "ACTIVE",
        bedSpaces: {
          some: {
            OR: [
              { status: "AVAILABLE" },
              {
                status: "PAID",
                bookings: {
                  none: {
                    OR: [
                      { status: "CONFIRMED" },
                      {
                        status: { in: ["PENDING", "RESERVED"] },
                        expiresAt: { gt: now },
                      },
                      {
                        status: { in: ["PENDING", "RESERVED"] },
                        payments: { some: { status: { in: ["PAID", "PARTIALLY_PAID"] } } },
                      },
                    ],
                  },
                },
              },
              {
                AND: [
                  { status: "RESERVED" },
                  {
                    bookings: {
                      some: {
                        status: { in: ["PENDING", "RESERVED"] },
                        expiresAt: { lte: now },
                        payments: {
                          none: { status: { in: ["PAID", "PARTIALLY_PAID"] } },
                        },
                      },
                    },
                  },
                  {
                    bookings: {
                      none: {
                        OR: [
                          { status: "CONFIRMED" },
                          { status: "PENDING", expiresAt: { gt: now } },
                          { status: "RESERVED", expiresAt: { gt: now } },
                          {
                            status: { in: ["PENDING", "RESERVED"] },
                            payments: {
                              some: { status: { in: ["PAID", "PARTIALLY_PAID"] } },
                            },
                          },
                        ],
                      },
                    },
                  },
                ],
              },
            ],
          },
        },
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
      { error: getAvailabilityErrorMessage(error) },
      { status: 503 }
    );
  }
}
