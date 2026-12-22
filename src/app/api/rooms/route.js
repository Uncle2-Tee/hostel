import { NextResponse } from "next/server";
import { connection } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { compareRoomNumbers } from "@/lib/room-order";
import { expireReservations } from "@/lib/reservations";

function getRoomStatus(bedSpaces, availableSpaces) {
  if (availableSpaces.length > 0) return "available";

  const statuses = new Set(bedSpaces.map((bedSpace) => bedSpace.status));
  if (statuses.size === 1 && statuses.has("RESERVED")) return "reserved";
  if (statuses.size === 1 && statuses.has("PAID")) return "paid";
  if (statuses.has("MAINTENANCE")) return "maintenance";
  return "unavailable";
}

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
    await expireReservations();
    const user = await getAuthenticatedUser();
    const now = new Date();
    const rooms = await prisma.room.findMany({
      where: {
        operationalStatus: "ACTIVE",
        bedSpaces: { some: {} },
      },
      include: {
        bedSpaces: {
          select: {
            id: true,
            code: true,
            status: true,
            pricePaisa: true,
            ...(user
              ? {
                  bookings: {
                    where: {
                      studentId: user.id,
                      OR: [
                        {
                          status: { in: ["PENDING", "RESERVED"] },
                          expiresAt: { gt: now },
                        },
                        {
                          status: "CONFIRMED",
                          allocation: { is: { status: "ACTIVE" } },
                        },
                      ],
                    },
                    select: {
                      id: true,
                      status: true,
                      allocation: { select: { bedSpaceId: true, status: true } },
                    },
                    take: 1,
                  },
                }
              : {}),
          },
          orderBy: { code: "asc" },
        },
        category: true,
        images: { orderBy: { position: "asc" }, take: 1 },
        floor: {
          include: {
            block: {
              include: {
                hostel: { select: { id: true, name: true, address: true, city: true } },
              },
            },
          },
        },
      },
      orderBy: { number: "asc" },
    });

    const sortedRooms = [...rooms].sort((left, right) =>
      compareRoomNumbers(left.number, right.number)
    );

    const response = NextResponse.json({
      rooms: sortedRooms.map((room) => {
        const hostel = room.floor.block.hostel;
        const availableBedSpaces = room.bedSpaces.filter(
          (bedSpace) => bedSpace.status === "AVAILABLE"
        );
        const representativeBedSpace = availableBedSpaces[0] ?? room.bedSpaces[0];
        const userReservedBedSpace = user
          ? room.bedSpaces.find(
              (bedSpace) =>
                bedSpace.status === "RESERVED" &&
                bedSpace.bookings.some(
                  (booking) =>
                    booking.status === "RESERVED" ||
                    (booking.status === "CONFIRMED" &&
                      booking.allocation?.status === "ACTIVE" &&
                      booking.allocation.bedSpaceId === bedSpace.id)
                )
            )
          : null;
        const userPaymentHoldBedSpace = user
          ? room.bedSpaces.find(
              (bedSpace) =>
                bedSpace.status === "RESERVED" &&
                bedSpace.bookings.some((booking) => booking.status === "PENDING")
            )
          : null;
        const userPaidBedSpace = user
          ? room.bedSpaces.find(
              (bedSpace) =>
                bedSpace.status === "PAID" &&
                bedSpace.bookings.some(
                  (booking) =>
                    booking.status === "CONFIRMED" &&
                    booking.allocation?.status === "ACTIVE" &&
                    booking.allocation.bedSpaceId === bedSpace.id
                )
            )
          : null;

        return {
          id: room.id,
          bedSpaceId: availableBedSpaces[0]?.id ?? null,
          myReservedBedSpaceId: userReservedBedSpace?.id ?? null,
          myPendingPaymentBedSpaceId: userPaymentHoldBedSpace?.id ?? null,
          myPaidBedSpaceId: userPaidBedSpace?.id ?? null,
          hostelId: hostel.id,
          hostelName: hostel.name,
          hostelLocation: `${hostel.address}, ${hostel.city}`,
          blockName: room.floor.block.name,
          floorNumber: room.floor.number,
          roomNumber: room.number,
          description: room.description,
          type: room.category.name,
          status: getRoomStatus(room.bedSpaces, availableBedSpaces),
          capacity: room.capacity,
          availableSpaces: availableBedSpaces.length,
          price: representativeBedSpace.pricePaisa / 100,
          image: room.images[0]?.url ?? "",
          bedSpaces: room.bedSpaces.map((bedSpace) => ({
            id: bedSpace.id,
            code: bedSpace.code,
            status: bedSpace.status.toLowerCase(),
            price: bedSpace.pricePaisa / 100,
          })),
        };
      }),
    });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    console.error("Could not load live room availability:", error);
    return NextResponse.json(
      { error: getAvailabilityErrorMessage(error) },
      { status: 503 }
    );
  }
}
