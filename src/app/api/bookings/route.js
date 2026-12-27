import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getAuthenticatedUser, isSameOrigin } from "@/lib/auth";
import { resolveBedSpaceId } from "@/lib/bed-space";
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
    const resolvedBedSpaceId = await resolveBedSpaceId(prisma, bedSpaceId);
    const existing = await prisma.booking.findUnique({
      where: { studentId_idempotencyKey: { studentId: user.id, idempotencyKey } },
      select: { reference: true, status: true, expiresAt: true },
    });
    if (existing) return NextResponse.json({ booking: existing });

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 48 * 60 * 60 * 1000);
    const booking = await prisma.$transaction(
      async (transaction) => {
        const lockedBedSpaces = await transaction.$queryRaw`
          WITH locked_user AS MATERIALIZED (
            SELECT "id" FROM "User" WHERE "id" = ${user.id} FOR UPDATE
          )
          SELECT bed."id"
          FROM "BedSpace" bed
          JOIN locked_user ON TRUE
          WHERE bed."id" = ${resolvedBedSpaceId}
          FOR UPDATE OF bed
        `;
        if (lockedBedSpaces.length === 0) {
          throw Object.assign(new Error("Room not found."), { reservationStatus: 404 });
        }

        const duplicate = await transaction.booking.findUnique({
          where: { studentId_idempotencyKey: { studentId: user.id, idempotencyKey } },
          select: { reference: true, status: true, expiresAt: true },
        });
        if (duplicate) return duplicate;

        const bedSpace = await transaction.bedSpace.findUnique({
          where: { id: resolvedBedSpaceId },
          relationLoadStrategy: "join",
          select: {
            status: true,
            pricePaisa: true,
            room: {
              select: {
                floor: {
                  select: {
                    block: {
                      select: {
                        hostel: { select: { organizationId: true } },
                      },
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
            bedSpaceId: resolvedBedSpaceId,
            status: { in: ["PENDING", "RESERVED"] },
            expiresAt: { lte: now },
            payments: { none: { status: { in: ["PAID", "PARTIALLY_PAID"] } } },
          },
          data: { status: "EXPIRED" },
        });

        const activeBooking = await transaction.booking.findFirst({
          where: {
            bedSpaceId: resolvedBedSpaceId,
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

        const releasedExpiredReservation =
          expiredBookings.count > 0 &&
          !activeBooking &&
          bedSpace.status === "RESERVED";
        const releasedStalePaidSpace =
          !activeBooking && bedSpace.status === "PAID";
        const releasedUnavailableBedSpace =
          releasedExpiredReservation || releasedStalePaidSpace;
        if (releasedUnavailableBedSpace) {
          await transaction.bedSpace.update({
            where: { id: resolvedBedSpaceId },
            data: { status: "AVAILABLE" },
          });
        }

        if (
          activeBooking ||
          (bedSpace.status !== "AVAILABLE" && !releasedUnavailableBedSpace)
        ) {
          throw Object.assign(
            new Error("This room is no longer available. Choose another available room."),
            { reservationStatus: 409 }
          );
        }

        const [currentPeriod] = await transaction.$queryRaw`
          SELECT "id"
          FROM "AccommodationPeriod"
          WHERE "status" = 'ACTIVE'
            AND "startsAt" <= ${now}
            AND "endsAt" > ${now}
          ORDER BY "startsAt" DESC
          LIMIT 1
          FOR UPDATE
        `;
        if (!currentPeriod) {
          throw Object.assign(new Error("No accommodation period is currently available."), {
            reservationStatus: 400,
          });
        }

        const studentBooking = await transaction.booking.findFirst({
          where: {
            studentId: user.id,
            accommodationPeriodId: currentPeriod.id,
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
            bedSpaceId: resolvedBedSpaceId,
            accommodationPeriodId: currentPeriod.id,
            status: "RESERVED",
            amountMinor: bedSpace.pricePaisa,
            currency: "GHS",
            expiresAt,
            idempotencyKey,
          },
          select: { reference: true, status: true, expiresAt: true },
        });
        await transaction.bedSpace.update({
          where: { id: resolvedBedSpaceId },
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
