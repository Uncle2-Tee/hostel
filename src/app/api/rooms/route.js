import { NextResponse } from "next/server";
import { connection } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { compareRoomNumbers } from "@/lib/room-order";

const reservingBookingStatuses = ["PENDING", "RESERVED"];
const paidPaymentStatuses = ["PAID", "PARTIALLY_PAID"];

function isActiveBooking(booking, now) {
  return (
    booking.status === "CONFIRMED" ||
    (reservingBookingStatuses.includes(booking.status) && booking.expiresAt > now) ||
    (reservingBookingStatuses.includes(booking.status) &&
      booking.payments.some((payment) => paidPaymentStatuses.includes(payment.status)))
  );
}

function isExpiredUnpaidBooking(booking, now) {
  return (
    reservingBookingStatuses.includes(booking.status) &&
    booking.expiresAt &&
    booking.expiresAt <= now &&
    !booking.payments.some((payment) => paidPaymentStatuses.includes(payment.status))
  );
}

function isCurrentUserBooking(booking, userId, now) {
  return (
    booking.studentId === userId &&
    ((reservingBookingStatuses.includes(booking.status) && booking.expiresAt > now) ||
      (booking.status === "CONFIRMED" && booking.allocation?.status === "ACTIVE"))
  );
}

function getLiveBedSpaceStatus(bedSpace, now) {
  const hasActiveBooking = bedSpace.bookings.some((booking) =>
    isActiveBooking(booking, now)
  );
  if (bedSpace.status === "PAID" && !hasActiveBooking) {
    return "AVAILABLE";
  }

  if (
    bedSpace.status === "RESERVED" &&
    bedSpace.bookings.some((booking) => isExpiredUnpaidBooking(booking, now)) &&
    !hasActiveBooking
  ) {
    return "AVAILABLE";
  }
  return bedSpace.status;
}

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
    const now = new Date();
    const [user, rooms] = await Promise.all([
      getAuthenticatedUser(),
      prisma.room.findMany({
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
              bookings: {
                  where: {
                    OR: [
                      { status: "CONFIRMED" },
                      {
                        status: { in: reservingBookingStatuses },
                        expiresAt: { gt: now },
                      },
                      {
                        status: { in: reservingBookingStatuses },
                        payments: { some: { status: { in: paidPaymentStatuses } } },
                      },
                      {
                        status: { in: reservingBookingStatuses },
                        expiresAt: { lte: now },
                        payments: { none: { status: { in: paidPaymentStatuses } } },
                      },
                    ],
                  },
                  select: {
                    studentId: true,
                    status: true,
                    expiresAt: true,
                    allocation: { select: { bedSpaceId: true, status: true } },
                    payments: { select: { status: true } },
                  },
              },
            },
            orderBy: { code: "asc" },
          },
          category: true,
          images: { orderBy: { position: "asc" }, take: 10 },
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
      }),
    ]);

    const sortedRooms = [...rooms].sort((left, right) =>
      compareRoomNumbers(left.number, right.number)
    );

    const response = NextResponse.json({
      rooms: sortedRooms.map((room) => {
        const hostel = room.floor.block.hostel;
        const bedSpaces = room.bedSpaces.map((bedSpace) => ({
          ...bedSpace,
          status: getLiveBedSpaceStatus(bedSpace, now),
        }));
        const availableBedSpaces = bedSpaces.filter(
          (bedSpace) => bedSpace.status === "AVAILABLE"
        );
        const representativeBedSpace = availableBedSpaces[0] ?? room.bedSpaces[0];
        const userReservedBedSpace = user
          ? bedSpaces.find(
              (bedSpace) =>
                bedSpace.status === "RESERVED" &&
                bedSpace.bookings.some(
                  (booking) =>
                    isCurrentUserBooking(booking, user.id, now) &&
                    (booking.status === "RESERVED" ||
                      (booking.status === "CONFIRMED" &&
                        booking.allocation?.status === "ACTIVE" &&
                        booking.allocation.bedSpaceId === bedSpace.id))
                )
            )
          : null;
        const userPaymentHoldBedSpace = user
          ? bedSpaces.find(
              (bedSpace) =>
                bedSpace.status === "RESERVED" &&
                bedSpace.bookings.some(
                  (booking) =>
                    isCurrentUserBooking(booking, user.id, now) &&
                    booking.status === "PENDING"
                )
            )
          : null;
        const userPaidBedSpace = user
          ? bedSpaces.find(
              (bedSpace) =>
                bedSpace.status === "PAID" &&
                bedSpace.bookings.some(
                  (booking) =>
                    isCurrentUserBooking(booking, user.id, now) &&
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
          hostelName: "Tripple Blessed Hostel",
          hostelLocation: hostel.city || hostel.address || "Accra",
          blockName: room.floor.block.name,
          floorNumber: room.floor.number,
          roomNumber: room.number,
          description: room.description,
          type: room.category.name,
          status: getRoomStatus(bedSpaces, availableBedSpaces),
          capacity: room.capacity,
          availableSpaces: availableBedSpaces.length,
          price: representativeBedSpace.pricePaisa / 100,
          image: room.images[0]?.url ?? "",
          images: room.images.map((image) => image.url),
          bedSpaces: bedSpaces.map((bedSpace) => ({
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
