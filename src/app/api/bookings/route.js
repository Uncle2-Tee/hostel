import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getAuthenticatedUser, isSameOrigin } from "@/lib/auth";
import { createBookingReference } from "@/lib/booking-reference";
import { prisma } from "@/lib/prisma";

function isValidId(value) {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
}

export async function POST(request) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { error: "Reservations are unavailable until the database is configured." },
      { status: 503 }
    );
  }

  let user;
  try {
    user = await getAuthenticatedUser();
  } catch (error) {
    console.error("Could not verify reservation session:", error);
    return NextResponse.json({ error: "Could not verify your session." }, { status: 503 });
  }
  if (!user) {
    return NextResponse.json({ error: "Sign in before reserving a room." }, { status: 401 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Enter valid reservation details." }, { status: 400 });
  }

  const bedSpaceId = body.bedSpaceId;
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const idempotencyKey = request.headers.get("idempotency-key");
  if (
    !isValidId(bedSpaceId) ||
    name.length < 2 ||
    name.length > 161 ||
    phone.length < 7 ||
    phone.length > 40 ||
    !/^[+0-9(). -]+$/.test(phone) ||
    phone.replace(/\D/g, "").length < 7 ||
    typeof idempotencyKey !== "string" ||
    !/^[a-zA-Z0-9_-]{16,80}$/.test(idempotencyKey)
  ) {
    return NextResponse.json(
      { error: "Enter a valid name and phone number." },
      { status: 400 }
    );
  }

  try {
    const existing = await prisma.booking.findUnique({
      where: { studentId_idempotencyKey: { studentId: user.id, idempotencyKey } },
      select: { reference: true, status: true, expiresAt: true },
    });
    if (existing) return NextResponse.json({ booking: existing });

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 48 * 60 * 60 * 1000);
    const booking = await prisma.$transaction(
      async (transaction) => {
        await transaction.$queryRaw`
          SELECT "id" FROM "User" WHERE "id" = ${user.id} FOR UPDATE
        `;
        await transaction.$queryRaw`
          SELECT "id" FROM "BedSpace" WHERE "id" = ${bedSpaceId} FOR UPDATE
        `;

        const duplicate = await transaction.booking.findUnique({
          where: { studentId_idempotencyKey: { studentId: user.id, idempotencyKey } },
          select: { reference: true, status: true, expiresAt: true },
        });
        if (duplicate) return duplicate;

        const bedSpace = await transaction.bedSpace.findUnique({
          where: { id: bedSpaceId },
          include: {
            room: {
              include: {
                floor: {
                  include: {
                    block: {
                      include: { hostel: true },
                    },
                  },
                },
              },
            },
          },
        });
        if (!bedSpace) {
          throw Object.assign(new Error("Room not found."), { reservationStatus: 404 });
        }

        const expiredBookings = await transaction.booking.updateMany({
          where: {
            bedSpaceId,
            status: { in: ["PENDING", "RESERVED"] },
            expiresAt: { lte: now },
            payments: { none: { status: { in: ["PAID", "PARTIALLY_PAID"] } } },
          },
          data: { status: "EXPIRED" },
        });

        const activeBooking = await transaction.booking.findFirst({
          where: {
            bedSpaceId,
            OR: [
              { status: "CONFIRMED" },
              { status: "PENDING", expiresAt: { gt: now } },
              { status: "RESERVED", expiresAt: { gt: now } },
              {
                status: { in: ["PENDING", "RESERVED"] },
                payments: { some: { status: { in: ["PAID", "PARTIALLY_PAID"] } } },
              },
            ],
          },
          select: { id: true },
        });

        if (expiredBookings.count > 0 && !activeBooking && bedSpace.status === "RESERVED") {
          await transaction.bedSpace.update({
            where: { id: bedSpaceId },
            data: { status: "AVAILABLE" },
          });
        }

        const refreshedBed = await transaction.bedSpace.findUnique({
          where: { id: bedSpaceId },
          select: { status: true, pricePaisa: true },
        });
        if (activeBooking || refreshedBed.status !== "AVAILABLE") {
          throw Object.assign(
            new Error("This room is no longer available. Choose another available room."),
            { reservationStatus: 409 }
          );
        }

        const currentPeriod = await transaction.accommodationPeriod.findFirst({
          where: {
            status: "ACTIVE",
            startsAt: { lte: now },
            endsAt: { gt: now },
          },
          orderBy: { startsAt: "desc" },
          select: { id: true },
        });
        if (!currentPeriod) {
          throw Object.assign(new Error("No accommodation period is currently available."), {
            reservationStatus: 400,
          });
        }
        await transaction.$queryRaw`
          SELECT "id" FROM "AccommodationPeriod" WHERE "id" = ${currentPeriod.id} FOR UPDATE
        `;
        const period = await transaction.accommodationPeriod.findFirst({
          where: {
            id: currentPeriod.id,
            status: "ACTIVE",
            startsAt: { lte: now },
            endsAt: { gt: now },
          },
          select: { id: true },
        });
        if (!period) {
          throw Object.assign(new Error("That accommodation period is unavailable."), {
            reservationStatus: 400,
          });
        }

        const studentBooking = await transaction.booking.findFirst({
          where: {
            studentId: user.id,
            accommodationPeriodId: period.id,
            OR: [
              { status: "CONFIRMED" },
              { status: "PENDING", expiresAt: { gt: now } },
              { status: "RESERVED", expiresAt: { gt: now } },
              {
                status: { in: ["PENDING", "RESERVED"] },
                payments: { some: { status: { in: ["PAID", "PARTIALLY_PAID"] } } },
              },
            ],
          },
          select: { id: true },
        });
        if (studentBooking) {
          throw Object.assign(
            new Error("You already have an active reservation for this period."),
            { reservationStatus: 409 }
          );
        }

        const nameParts = name.split(/\s+/);
        const firstName = nameParts[0];
        const lastName = nameParts.slice(1).join(" ") || firstName;
        await transaction.user.update({
          where: { id: user.id },
          data: { firstName, lastName, phone },
        });
        const created = await transaction.booking.create({
          data: {
            reference: await createBookingReference(transaction, firstName, lastName),
            organizationId: bedSpace.room.floor.block.hostel.organizationId,
            studentId: user.id,
            bedSpaceId,
            accommodationPeriodId: period.id,
            status: "RESERVED",
            amountMinor: refreshedBed.pricePaisa,
            currency: "GHS",
            expiresAt,
            idempotencyKey,
          },
          select: { reference: true, status: true, expiresAt: true },
        });
        await transaction.bedSpace.update({
          where: { id: bedSpaceId },
          data: { status: "RESERVED" },
        });
        return created;
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 10000,
        timeout: 30000,
      }
    );

    return NextResponse.json({ booking }, { status: 201 });
  } catch (error) {
    if (error?.reservationStatus) {
      return NextResponse.json(
        { error: error.message },
        { status: error.reservationStatus }
      );
    }
    if (error?.code === "P2034") {
      return NextResponse.json(
        { error: "Another reservation was made at the same time. Please check availability and try again." },
        { status: 409 }
      );
    }
    if (error?.code === "P2028") {
      return NextResponse.json(
        { error: "The reservation took too long to complete. Refresh the page and try again." },
        { status: 503 }
      );
    }
    if (error?.code === "P2002") {
      const existing = await prisma.booking.findUnique({
        where: { studentId_idempotencyKey: { studentId: user.id, idempotencyKey } },
        select: { reference: true, status: true, expiresAt: true },
      });
      if (existing) return NextResponse.json({ booking: existing });
      const target = error.meta?.target;
      const targetFields = Array.isArray(target) ? target : [target];
      if (targetFields.some((field) => typeof field === "string" && /studentnumber/i.test(field))) {
        return NextResponse.json(
          { error: "That student index number is already registered to another account." },
          { status: 409 }
        );
      }
    }

    const errorCode =
      typeof error?.code === "string"
        ? error.code
        : typeof error?.errorCode === "string"
          ? error.errorCode
          : null;
    console.error("Room reservation failed:", {
      name: error?.name,
      code: errorCode,
    });
    const diagnostic =
      process.env.NODE_ENV === "development"
        ? ` (${errorCode || error?.name || "unknown error"})`
        : "";
    return NextResponse.json(
      { error: `Could not create the reservation. Check database setup and try again.${diagnostic}` },
      { status: 503 }
    );
  }
}
