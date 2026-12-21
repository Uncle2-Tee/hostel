import { NextResponse } from "next/server";
import { getAuthenticatedUser, isSameOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const priorities = ["LOW", "MEDIUM", "HIGH"];

function isValidId(value) {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
}

async function requireStudent() {
  const user = await getAuthenticatedUser();
  if (!user) {
    throw Object.assign(new Error("Sign in to access student maintenance."), { status: 401 });
  }

  const student = await prisma.studentProfile.findUnique({
    where: { userId: user.id },
    select: { userId: true },
  });
  if (!student) {
    throw Object.assign(new Error("A student account is required to submit maintenance requests."), {
      status: 403,
    });
  }
  return user;
}

function accessErrorResponse(error, fallback, logMessage) {
  if (error.status) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error(logMessage, error);
  const errorCode =
    typeof error?.code === "string"
      ? error.code
      : typeof error?.name === "string"
        ? error.name
        : "unknown";
  const diagnostic =
    process.env.NODE_ENV === "development" ? ` (${errorCode})` : "";
  return NextResponse.json({ error: `${fallback}${diagnostic}` }, { status: 503 });
}

export async function GET() {
  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { error: "Maintenance requests are unavailable until the database is configured." },
      { status: 503 }
    );
  }

  try {
    const user = await requireStudent();
    const [bookings, requests] = await Promise.all([
      prisma.booking.findMany({
        where: {
          studentId: user.id,
          allocation: { is: { status: "ACTIVE" } },
          payments: { some: { status: "PAID" } },
        },
        select: {
          bedSpace: {
            select: {
              code: true,
              room: { select: { id: true, number: true } },
            },
          },
        },
      }),
      prisma.maintenanceRequest.findMany({
        where: { studentId: user.id },
        select: {
          id: true,
          roomId: true,
          title: true,
          description: true,
          status: true,
          priority: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    ]);

    const rooms = [...new Map(bookings.map(({ bedSpace }) => [
      bedSpace.room.id,
      { id: bedSpace.room.id, number: bedSpace.room.number, bedSpaceCode: bedSpace.code },
    ])).values()];
    const roomNumbers = new Map(rooms.map((room) => [room.id, room.number]));
    const missingRoomIds = [...new Set(
      requests.map((request) => request.roomId).filter((roomId) => !roomNumbers.has(roomId))
    )];
    if (missingRoomIds.length) {
      const historicalRooms = await prisma.room.findMany({
        where: { id: { in: missingRoomIds } },
        select: { id: true, number: true },
      });
      for (const room of historicalRooms) roomNumbers.set(room.id, room.number);
    }

    return NextResponse.json({
      rooms,
      requests: requests.map(({ roomId, ...request }) => ({
        ...request,
        roomNumber: roomNumbers.get(roomId) ?? "Unavailable",
      })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return accessErrorResponse(
      error,
      "Could not load maintenance requests.",
      "Could not load student maintenance requests:"
    );
  }
}

export async function POST(request) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }
  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { error: "Maintenance requests are unavailable until the database is configured." },
      { status: 503 }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Enter valid maintenance request details." }, { status: 400 });
  }

  const roomId = body?.roomId;
  const requesterName = typeof body?.requesterName === "string"
    ? body.requesterName.trim()
    : "";
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  const priority = body?.priority ?? "MEDIUM";
  const isPublicRequest = body?.public === true;

  if (isPublicRequest) {
    if (requesterName.length < 2 || requesterName.length > 161) {
      return NextResponse.json(
        { error: "Enter your full name." },
        { status: 400 }
      );
    }
    if (description.length < 10 || description.length > 2000) {
      return NextResponse.json(
        { error: "Describe the maintenance problem in 10 to 2000 characters." },
        { status: 400 }
      );
    }
    if (!isValidId(roomId)) {
      return NextResponse.json(
        { error: "Select the room with the maintenance problem." },
        { status: 400 }
      );
    }

    try {
      const room = await prisma.room.findUnique({
        where: { id: roomId },
        select: { id: true, number: true },
      });
      if (!room) {
        return NextResponse.json(
          { error: "Select a valid room." },
          { status: 400 }
        );
      }

      const maintenanceRequest = await prisma.maintenanceRequest.create({
        data: {
          roomId: room.id,
          requesterName,
          title: description.length <= 100 ? description : `${description.slice(0, 97)}...`,
          description,
          priority: "MEDIUM",
        },
        select: { id: true, title: true, requesterName: true, status: true, createdAt: true },
      });
      return NextResponse.json({ maintenanceRequest }, { status: 201 });
    } catch (error) {
      return accessErrorResponse(
        error,
        "Could not submit your maintenance request.",
        "Could not submit public student maintenance request:"
      );
    }
  }

  if (
    !isValidId(roomId) ||
    title.length < 3 ||
    title.length > 100 ||
    description.length < 10 ||
    description.length > 2000 ||
    !priorities.includes(priority)
  ) {
    return NextResponse.json(
      { error: "Provide a room, a short title, a description, and a valid priority." },
      { status: 400 }
    );
  }

  try {
    const user = await requireStudent();
    const eligibleBooking = await prisma.booking.findFirst({
      where: {
        studentId: user.id,
        bedSpace: { is: { roomId } },
        allocation: { is: { status: "ACTIVE" } },
        payments: { some: { status: "PAID" } },
      },
      select: { id: true },
    });
    if (!eligibleBooking) {
      return NextResponse.json(
        { error: "Maintenance requests can only be made for your current paid room." },
        { status: 403 }
      );
    }

    const maintenanceRequest = await prisma.maintenanceRequest.create({
      data: {
        roomId,
        studentId: user.id,
        title,
        description,
        priority,
      },
      select: { id: true, title: true, status: true, createdAt: true },
    });
    return NextResponse.json({ maintenanceRequest }, { status: 201 });
  } catch (error) {
    return accessErrorResponse(
      error,
      "Could not submit your maintenance request.",
      "Could not submit student maintenance request:"
    );
  }
}
