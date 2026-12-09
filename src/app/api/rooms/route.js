import { NextResponse } from "next/server";
import { expireReservations } from "@/lib/reservations";
import { prisma } from "@/lib/prisma";

function getRoomStatus(bedSpaces, availableSpaces) {
  if (availableSpaces.length > 0) return "available";

  const statuses = new Set(bedSpaces.map((bedSpace) => bedSpace.status));
  if (statuses.size === 1 && statuses.has("RESERVED")) return "reserved";
  if (statuses.size === 1 && statuses.has("PAID")) return "paid";
  if (statuses.has("MAINTENANCE")) return "maintenance";
  return "unavailable";
}

export async function GET() {
  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { error: "Live room availability is unavailable until the database is configured." },
      { status: 503 }
    );
  }

  try {
    await expireReservations();
    const rooms = await prisma.room.findMany({
      where: {
        operationalStatus: "ACTIVE",
        bedSpaces: { some: {} },
      },
      include: {
        bedSpaces: {
          select: { id: true, code: true, status: true, pricePaisa: true },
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

    return NextResponse.json({
      rooms: rooms.map((room) => {
        const hostel = room.floor.block.hostel;
        const availableBedSpaces = room.bedSpaces.filter(
          (bedSpace) => bedSpace.status === "AVAILABLE"
        );
        const representativeBedSpace = availableBedSpaces[0] ?? room.bedSpaces[0];

        return {
          id: room.id,
          bedSpaceId: availableBedSpaces[0]?.id ?? null,
          hostelId: hostel.id,
          hostelName: hostel.name,
          hostelLocation: `${hostel.address}, ${hostel.city}`,
          roomNumber: room.number,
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
  } catch (error) {
    console.error("Could not load live room availability:", error);
    return NextResponse.json({ error: "Could not load live room availability." }, { status: 503 });
  }
}
