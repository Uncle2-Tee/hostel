import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin";
import { hashPassword, isSameOrigin } from "@/lib/auth";
import { createBookingReference } from "@/lib/booking-reference";
import { expireReservations } from "@/lib/reservations";
import { prisma } from "@/lib/prisma";

function fail(status, message) {
  throw Object.assign(new Error(message), { adminStatus: status });
}

function isValidId(value) {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
}

function bedSpaceCode(index) {
  let value = index;
  let code = "";
  while (value >= 0) {
    code = String.fromCharCode(65 + (value % 26)) + code;
    value = Math.floor(value / 26) - 1;
  }
  return code;
}

function parseBedSpacePrice(value) {
  const priceValue = typeof value === "string" ? value : "";
  if (!/^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/.test(priceValue)) {
    fail(400, "Enter a valid bed-space price in Ghana cedis.");
  }
  const [wholeCedis, fractionalCedis = ""] = priceValue.split(".");
  const pricePaisa = Number(wholeCedis) * 100 + Number(fractionalCedis.padEnd(2, "0"));
  if (!Number.isSafeInteger(pricePaisa) || pricePaisa < 1 || pricePaisa > 2147483647) {
    fail(400, "Bed-space price must be greater than zero and within the supported range.");
  }
  return pricePaisa;
}

async function createRoom(admin, body) {
  const floorId = body.floorId;
  const categoryId = body.categoryId;
  const number = typeof body.number === "string" ? body.number.trim() : "";
  const capacityValue = typeof body.capacity === "string" ? body.capacity : "";
  if (
    !isValidId(floorId) ||
    !isValidId(categoryId) ||
    number.length < 1 ||
    number.length > 32 ||
    !/^\d+$/.test(capacityValue)
  ) {
    fail(400, "Provide a room number, floor, category, and valid capacity.");
  }

  const capacity = Number(capacityValue);
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 50) {
    fail(400, "Room capacity must be between 1 and 50 bed spaces.");
  }
  const pricePaisa = parseBedSpacePrice(body.priceGhs);

  await prisma.$transaction(async (transaction) => {
    const floor = await transaction.floor.findFirst({
      where: {
        id: floorId,
        block: { hostel: { organizationId: admin.organizationId } },
      },
      select: { id: true, block: { select: { hostelId: true } } },
    });
    if (!floor) fail(404, "Choose a floor belonging to your organization.");

    const category = await transaction.roomCategory.findFirst({
      where: { id: categoryId, hostelId: floor.block.hostelId },
      select: { id: true },
    });
    if (!category) fail(400, "Choose a room category for the selected hostel.");

    const room = await transaction.room.create({
      data: {
        number,
        capacity,
        floorId: floor.id,
        categoryId: category.id,
        bedSpaces: {
          create: Array.from({ length: capacity }, (_, index) => ({
            code: bedSpaceCode(index),
            pricePaisa,
          })),
        },
      },
      select: { id: true },
    });
    await writeAudit(
      transaction,
      admin,
      "ROOM_CREATED",
      "Room",
      room.id,
      { number, capacity, floorId, categoryId, pricePaisa }
    );
  });
}

function getStudentFields(body) {
  const firstName = typeof body.firstName === "string" ? body.firstName.trim() : "";
  const lastName = typeof body.lastName === "string" ? body.lastName.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const studentNumber = typeof body.studentNumber === "string" ? body.studentNumber.trim() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const institution = typeof body.institution === "string" ? body.institution.trim() : "";
  const programme = typeof body.programme === "string" ? body.programme.trim() : "";
  const academicLevel = typeof body.academicLevel === "string" ? body.academicLevel.trim() : "";

  if (
    firstName.length < 1 ||
    firstName.length > 80 ||
    lastName.length < 1 ||
    lastName.length > 80 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    studentNumber.length < 1 ||
    studentNumber.length > 80 ||
    phone.length > 40 ||
    institution.length > 160 ||
    programme.length > 160 ||
    academicLevel.length > 80
  ) {
    fail(400, "Provide valid student and contact details.");
  }

  return {
    firstName,
    lastName,
    email,
    studentNumber,
    phone: phone || null,
    institution: institution || null,
    programme: programme || null,
    academicLevel: academicLevel || null,
  };
}

async function writeAudit(transaction, admin, action, entityType, entityId, metadata) {
  await transaction.auditLog.create({
    data: {
      actorId: admin.user.id,
      action,
      entityType,
      entityId,
      metadata,
    },
  });
}

async function createStudent(admin, body) {
  const fields = getStudentFields(body);
  if (typeof body.password !== "string" || body.password.length < 8 || body.password.length > 128) {
    fail(400, "Set a temporary password between 8 and 128 characters.");
  }

  await prisma.$transaction(async (transaction) => {
    const user = await transaction.user.create({
      data: {
        firstName: fields.firstName,
        lastName: fields.lastName,
        email: fields.email,
        phone: fields.phone,
        passwordHash: hashPassword(body.password),
        student: {
          create: {
            studentNumber: fields.studentNumber,
            institution: fields.institution,
            programme: fields.programme,
            academicLevel: fields.academicLevel,
          },
        },
      },
      select: { id: true },
    });
    await writeAudit(
      transaction,
      admin,
      "STUDENT_CREATED",
      "User",
      user.id,
      { email: fields.email, studentNumber: fields.studentNumber }
    );
  });
}

async function updateStudent(admin, body) {
  if (!isValidId(body.userId)) fail(400, "Choose a valid student account.");
  const fields = getStudentFields(body);
  const resetPassword = typeof body.password === "string" && body.password.length > 0;
  if (resetPassword && (body.password.length < 8 || body.password.length > 128)) {
    fail(400, "A new password must be between 8 and 128 characters.");
  }

  await prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`
      SELECT "id" FROM "User" WHERE "id" = ${body.userId} FOR UPDATE
    `;
    const student = await transaction.user.findFirst({
      where: { id: body.userId, student: { isNot: null } },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        memberships: { where: { role: "ADMIN" }, select: { id: true } },
        student: { select: { id: true } },
      },
    });
    if (!student) fail(404, "Student account not found.");
    if (student.memberships.length > 0) fail(409, "Admin accounts cannot be edited from this screen.");

    await transaction.user.update({
      where: { id: student.id },
      data: {
        firstName: fields.firstName,
        lastName: fields.lastName,
        email: fields.email,
        phone: fields.phone,
        ...(resetPassword ? { passwordHash: hashPassword(body.password) } : {}),
      },
    });
    if (resetPassword) {
      await transaction.authSession.deleteMany({ where: { userId: student.id } });
    }
    await transaction.studentProfile.update({
      where: { id: student.student.id },
      data: {
        studentNumber: fields.studentNumber,
        institution: fields.institution,
        programme: fields.programme,
        academicLevel: fields.academicLevel,
      },
    });
    await writeAudit(
      transaction,
      admin,
      "STUDENT_UPDATED",
      "User",
      student.id,
      { email: fields.email, studentNumber: fields.studentNumber, passwordReset: resetPassword }
    );
  });
}

async function createReservation(admin, body) {
  if (!isValidId(body.userId) || !isValidId(body.bedSpaceId) || !isValidId(body.periodId)) {
    fail(400, "Choose a valid student, bed space, and accommodation period.");
  }

  await expireReservations();
  await prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`
      SELECT "id" FROM "User" WHERE "id" = ${body.userId} FOR UPDATE
    `;
    await transaction.$queryRaw`
      SELECT bs."id" FROM "BedSpace" bs
      JOIN "Room" r ON r."id" = bs."roomId"
      JOIN "Floor" f ON f."id" = r."floorId"
      JOIN "Block" b ON b."id" = f."blockId"
      JOIN "Hostel" h ON h."id" = b."hostelId"
      WHERE bs."id" = ${body.bedSpaceId}
        AND h."organizationId" = ${admin.organizationId}
      FOR UPDATE OF bs
    `;
    await transaction.$queryRaw`
      SELECT "id" FROM "AccommodationPeriod" WHERE "id" = ${body.periodId} FOR UPDATE
    `;

    const student = await transaction.user.findFirst({
      where: { id: body.userId, status: "ACTIVE", student: { isNot: null } },
      select: { id: true, firstName: true, lastName: true },
    });
    if (!student) fail(404, "Active student account not found.");

    const period = await transaction.accommodationPeriod.findFirst({
      where: { id: body.periodId, status: "ACTIVE", endsAt: { gt: new Date() } },
      select: { id: true },
    });
    if (!period) fail(409, "Choose an active accommodation period.");

    const bedSpace = await transaction.bedSpace.findFirst({
      where: {
        id: body.bedSpaceId,
        status: "AVAILABLE",
        room: {
          operationalStatus: "ACTIVE",
          floor: { block: { hostel: { organizationId: admin.organizationId } } },
        },
      },
      select: { id: true, pricePaisa: true },
    });
    if (!bedSpace) fail(409, "That bed space is no longer available.");

    const existingBooking = await transaction.booking.findFirst({
      where: {
        studentId: student.id,
        accommodationPeriodId: period.id,
        OR: [
          { status: "CONFIRMED" },
          { status: "PENDING", expiresAt: { gt: new Date() } },
          { status: "RESERVED", expiresAt: { gt: new Date() } },
          {
            status: { in: ["PENDING", "RESERVED"] },
            payments: { some: { status: { in: ["PAID", "PARTIALLY_PAID"] } } },
          },
        ],
      },
      select: { id: true },
    });
    if (existingBooking) fail(409, "This student already has an active booking for that period.");

    const booking = await transaction.booking.create({
      data: {
        reference: await createBookingReference(
          transaction,
          student.firstName,
          student.lastName
        ),
        organizationId: admin.organizationId,
        studentId: student.id,
        bedSpaceId: bedSpace.id,
        accommodationPeriodId: period.id,
        status: "RESERVED",
        amountMinor: bedSpace.pricePaisa,
        currency: "GHS",
        expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
      },
      select: { id: true },
    });
    await transaction.bedSpace.update({
      where: { id: bedSpace.id },
      data: { status: "RESERVED" },
    });
    await writeAudit(
      transaction,
      admin,
      "RESERVATION_CREATED",
      "Booking",
      booking.id,
      { studentId: student.id, bedSpaceId: bedSpace.id, periodId: period.id }
    );
  });
}

async function assignReservation(admin, body) {
  if (!isValidId(body.bookingId) || !isValidId(body.bedSpaceId)) {
    fail(400, "Choose a valid reservation and bed space.");
  }

  await prisma.$transaction(async (transaction) => {
    const booking = await transaction.booking.findFirst({
      where: { id: body.bookingId, organizationId: admin.organizationId },
      select: { id: true, status: true, expiresAt: true, bedSpaceId: true, amountMinor: true },
    });
    if (!booking) fail(404, "Reservation not found.");
    if (!["RESERVED", "CONFIRMED"].includes(booking.status)) {
      fail(409, "Only active reservations can be assigned to another bed.");
    }
    if (booking.status === "RESERVED" && booking.expiresAt && booking.expiresAt <= new Date()) {
      fail(409, "This reservation has expired. Refresh the list before continuing.");
    }
    if (booking.bedSpaceId === body.bedSpaceId) return;

    const bedSpaceIds = [booking.bedSpaceId, body.bedSpaceId].sort();
    for (const bedSpaceId of bedSpaceIds) {
      await transaction.$queryRaw`
        SELECT "id" FROM "BedSpace" WHERE "id" = ${bedSpaceId} FOR UPDATE
      `;
    }

    const refreshedBooking = await transaction.booking.findFirst({
      where: { id: booking.id, organizationId: admin.organizationId },
      select: { bedSpaceId: true, status: true, expiresAt: true },
    });
    if (!refreshedBooking || refreshedBooking.bedSpaceId !== booking.bedSpaceId) {
      fail(409, "The reservation changed while you were acting. Refresh and retry.");
    }
    if (!["RESERVED", "CONFIRMED"].includes(refreshedBooking.status)) {
      fail(409, "Only active reservations can be assigned to another bed.");
    }
    if (
      refreshedBooking.status === "RESERVED" &&
      refreshedBooking.expiresAt &&
      refreshedBooking.expiresAt <= new Date()
    ) {
      fail(409, "This reservation has expired. Refresh the list before continuing.");
    }

    const target = await transaction.bedSpace.findFirst({
      where: {
        id: body.bedSpaceId,
        status: "AVAILABLE",
        room: {
          operationalStatus: "ACTIVE",
          floor: { block: { hostel: { organizationId: admin.organizationId } } },
        },
      },
      select: { id: true, pricePaisa: true },
    });
    if (!target) fail(409, "That bed space is no longer available.");

    const payments = await transaction.payment.findMany({
      where: { bookingId: booking.id, status: { in: ["PAID", "PARTIALLY_PAID"] } },
      select: { id: true },
      take: 1,
    });
    if (payments.length > 0) {
      fail(409, "A booking with received payments cannot be reassigned.");
    }

    await transaction.booking.update({
      where: { id: booking.id },
      data: { bedSpaceId: target.id, amountMinor: target.pricePaisa },
    });

    const allocation = await transaction.allocation.findUnique({
      where: { bookingId: booking.id },
      select: { id: true },
    });
    if (allocation) {
      await transaction.allocation.update({
        where: { id: allocation.id },
        data: { bedSpaceId: target.id },
      });
    } else if (booking.status === "CONFIRMED") {
      await transaction.allocation.create({
        data: { bookingId: booking.id, bedSpaceId: target.id, status: "ACTIVE" },
      });
    }
    await transaction.bedSpace.update({
      where: { id: target.id },
      data: { status: "RESERVED" },
    });
    const otherActiveBooking = await transaction.booking.findFirst({
      where: {
        bedSpaceId: booking.bedSpaceId,
        id: { not: booking.id },
        OR: [
          { status: "CONFIRMED" },
          { status: "PENDING", expiresAt: { gt: new Date() } },
          { status: "RESERVED", expiresAt: { gt: new Date() } },
          {
            status: { in: ["PENDING", "RESERVED"] },
            payments: { some: { status: { in: ["PAID", "PARTIALLY_PAID"] } } },
          },
        ],
      },
      select: { id: true },
    });
    if (!otherActiveBooking) {
      await transaction.bedSpace.updateMany({
        where: { id: booking.bedSpaceId, status: { in: ["RESERVED", "PAID"] } },
        data: { status: "AVAILABLE" },
      });
    }
    await writeAudit(
      transaction,
      admin,
      "RESERVATION_REASSIGNED",
      "Booking",
      booking.id,
      { fromBedSpaceId: booking.bedSpaceId, toBedSpaceId: target.id }
    );
  });
}

async function updateReservationPeriod(admin, body) {
  if (!isValidId(body.bookingId) || !isValidId(body.periodId)) {
    fail(400, "Choose a valid reservation and accommodation period.");
  }

  await prisma.$transaction(async (transaction) => {
    const booking = await transaction.booking.findFirst({
      where: { id: body.bookingId, organizationId: admin.organizationId },
      select: {
        id: true,
        studentId: true,
        accommodationPeriodId: true,
        status: true,
      },
    });
    if (!booking) fail(404, "Reservation not found.");
    if (!["RESERVED", "CONFIRMED"].includes(booking.status)) {
      fail(409, "Only active reservations can be moved to another period.");
    }
    if (booking.accommodationPeriodId === body.periodId) return;

    await transaction.$queryRaw`
      SELECT "id" FROM "User" WHERE "id" = ${booking.studentId} FOR UPDATE
    `;
    await transaction.$queryRaw`
      SELECT "id" FROM "AccommodationPeriod" WHERE "id" = ${body.periodId} FOR UPDATE
    `;
    const refreshedBooking = await transaction.booking.findFirst({
      where: { id: booking.id, organizationId: admin.organizationId },
      select: {
        studentId: true,
        accommodationPeriodId: true,
        status: true,
        expiresAt: true,
      },
    });
    if (
      !refreshedBooking ||
      refreshedBooking.studentId !== booking.studentId ||
      refreshedBooking.accommodationPeriodId !== booking.accommodationPeriodId
    ) {
      fail(409, "The reservation changed while you were acting. Refresh and retry.");
    }
    if (!["RESERVED", "CONFIRMED"].includes(refreshedBooking.status)) {
      fail(409, "Only active reservations can be moved to another period.");
    }
    if (
      refreshedBooking.status === "RESERVED" &&
      refreshedBooking.expiresAt &&
      refreshedBooking.expiresAt <= new Date()
    ) {
      fail(409, "This reservation has expired. Refresh the list before continuing.");
    }

    const period = await transaction.accommodationPeriod.findFirst({
      where: { id: body.periodId, status: "ACTIVE", endsAt: { gt: new Date() } },
      select: { id: true },
    });
    if (!period) fail(409, "Choose an active accommodation period.");

    const duplicate = await transaction.booking.findFirst({
      where: {
        studentId: booking.studentId,
        accommodationPeriodId: period.id,
        id: { not: booking.id },
        OR: [
          { status: "CONFIRMED" },
          { status: "PENDING", expiresAt: { gt: new Date() } },
          { status: "RESERVED", expiresAt: { gt: new Date() } },
          {
            status: { in: ["PENDING", "RESERVED"] },
            payments: { some: { status: { in: ["PAID", "PARTIALLY_PAID"] } } },
          },
        ],
      },
      select: { id: true },
    });
    if (duplicate) fail(409, "This student already has an active booking for that period.");

    const receivedPayment = await transaction.payment.findFirst({
      where: { bookingId: booking.id, status: { in: ["PAID", "PARTIALLY_PAID"] } },
      select: { id: true },
    });
    if (receivedPayment) fail(409, "A booking with received payments cannot be moved to another period.");

    await transaction.booking.update({
      where: { id: booking.id },
      data: { accommodationPeriodId: period.id },
    });
    await writeAudit(
      transaction,
      admin,
      "RESERVATION_PERIOD_UPDATED",
      "Booking",
      booking.id,
      { from: booking.accommodationPeriodId, to: period.id }
    );
  });
}

async function updateBookingStatus(admin, body) {
  if (!isValidId(body.bookingId) || !["CONFIRMED", "CANCELLED"].includes(body.status)) {
    fail(400, "Choose a valid reservation status.");
  }

  await prisma.$transaction(async (transaction) => {
    const initialBooking = await transaction.booking.findFirst({
      where: { id: body.bookingId, organizationId: admin.organizationId },
      select: { id: true, bedSpaceId: true },
    });
    if (!initialBooking) fail(404, "Reservation not found.");
    await transaction.$queryRaw`
      SELECT "id" FROM "BedSpace" WHERE "id" = ${initialBooking.bedSpaceId} FOR UPDATE
    `;

    const booking = await transaction.booking.findFirst({
      where: { id: initialBooking.id, organizationId: admin.organizationId },
      select: {
        id: true,
        status: true,
        expiresAt: true,
        bedSpaceId: true,
        bedSpace: { select: { status: true } },
        allocation: { select: { id: true } },
      },
    });
    if (booking.bedSpaceId !== initialBooking.bedSpaceId) {
      fail(409, "The reservation changed while you were acting. Refresh and retry.");
    }
    const receivedPayment = await transaction.payment.findFirst({
      where: {
        bookingId: booking.id,
        status: { in: ["PAID", "PARTIALLY_PAID"] },
      },
      select: { id: true },
    });
    if (body.status === "CONFIRMED") {
      if (booking.status !== "RESERVED") fail(409, "Only active reservations can be confirmed.");
      if (booking.expiresAt && booking.expiresAt <= new Date() && !receivedPayment) {
        fail(409, "This reservation has expired. Refresh the list before continuing.");
      }
      if (booking.bedSpace.status !== "RESERVED") {
        fail(409, "The assigned bed is no longer reserved for this booking.");
      }

      await transaction.booking.update({
        where: { id: booking.id },
        data: { status: "CONFIRMED", expiresAt: null },
      });
      if (booking.allocation) {
        await transaction.allocation.update({
          where: { id: booking.allocation.id },
          data: { status: "ACTIVE", bedSpaceId: booking.bedSpaceId },
        });
      } else {
        await transaction.allocation.create({
          data: { bookingId: booking.id, bedSpaceId: booking.bedSpaceId, status: "ACTIVE" },
        });
      }
    } else {
      if (!["RESERVED", "CONFIRMED"].includes(booking.status)) {
        fail(409, "Only active reservations can be cancelled.");
      }
      if (receivedPayment) {
        fail(409, "This reservation has received payment. Resolve its payment before cancelling.");
      }
      await transaction.booking.update({
        where: { id: booking.id },
        data: { status: "CANCELLED", expiresAt: null },
      });
      if (booking.allocation) {
        await transaction.allocation.update({
          where: { id: booking.allocation.id },
          data: { status: "CANCELLED" },
        });
      }
      const activeBooking = await transaction.booking.findFirst({
        where: {
          bedSpaceId: booking.bedSpaceId,
          id: { not: booking.id },
          OR: [
            { status: "CONFIRMED" },
            { status: "PENDING", expiresAt: { gt: new Date() } },
            { status: "RESERVED", expiresAt: { gt: new Date() } },
            {
              status: { in: ["PENDING", "RESERVED"] },
              payments: { some: { status: { in: ["PAID", "PARTIALLY_PAID"] } } },
            },
          ],
        },
        select: { id: true },
      });
      if (!activeBooking) {
        await transaction.bedSpace.updateMany({
          where: { id: booking.bedSpaceId, status: { in: ["RESERVED", "PAID"] } },
          data: { status: "AVAILABLE" },
        });
      }
    }

    await writeAudit(
      transaction,
      admin,
      body.status === "CONFIRMED" ? "RESERVATION_CONFIRMED" : "RESERVATION_CANCELLED",
      "Booking",
      booking.id,
      { from: booking.status, to: body.status }
    );
  });
}

async function addBedSpace(admin, body) {
  if (!isValidId(body.roomId)) fail(400, "Choose a valid room.");

  await prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`
      SELECT r."id" FROM "Room" r
      JOIN "Floor" f ON f."id" = r."floorId"
      JOIN "Block" b ON b."id" = f."blockId"
      JOIN "Hostel" h ON h."id" = b."hostelId"
      WHERE r."id" = ${body.roomId}
        AND h."organizationId" = ${admin.organizationId}
      FOR UPDATE OF r
    `;

    const room = await transaction.room.findFirst({
      where: {
        id: body.roomId,
        floor: { block: { hostel: { organizationId: admin.organizationId } } },
      },
      select: {
        id: true,
        capacity: true,
        bedSpaces: { select: { code: true, pricePaisa: true } },
      },
    });
    if (!room) fail(404, "Room not found.");
    if (room.capacity !== room.bedSpaces.length) {
      fail(409, "Room capacity and configured bed spaces do not match. Resolve the inventory before adding a bed.");
    }
    if (room.capacity >= 50) fail(409, "A room cannot have more than 50 bed spaces.");
    const pricePaisa = room.bedSpaces[0]?.pricePaisa;
    if (pricePaisa === undefined) fail(409, "Add a priced bed space before expanding this room.");

    const existingCodes = new Set(room.bedSpaces.map((bedSpace) => bedSpace.code));
    let codeIndex = 0;
    while (existingCodes.has(bedSpaceCode(codeIndex))) codeIndex += 1;
    const code = bedSpaceCode(codeIndex);
    const bedSpace = await transaction.bedSpace.create({
      data: { roomId: room.id, code, status: "AVAILABLE", pricePaisa },
      select: { id: true },
    });
    await transaction.room.update({
      where: { id: room.id },
      data: { capacity: { increment: 1 } },
    });
    await writeAudit(
      transaction,
      admin,
      "BED_SPACE_ADDED",
      "BedSpace",
      bedSpace.id,
      { roomId: room.id, code }
    );
  });
}

async function removeBedSpace(admin, body) {
  if (!isValidId(body.bedSpaceId)) fail(400, "Choose a valid bed space.");

  await prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`
      SELECT r."id" FROM "Room" r
      JOIN "BedSpace" bs ON bs."roomId" = r."id"
      JOIN "Floor" f ON f."id" = r."floorId"
      JOIN "Block" b ON b."id" = f."blockId"
      JOIN "Hostel" h ON h."id" = b."hostelId"
      WHERE bs."id" = ${body.bedSpaceId}
        AND h."organizationId" = ${admin.organizationId}
      FOR UPDATE OF r, bs
    `;

    const bedSpace = await transaction.bedSpace.findFirst({
      where: {
        id: body.bedSpaceId,
        room: { floor: { block: { hostel: { organizationId: admin.organizationId } } } },
      },
      select: {
        id: true,
        code: true,
        status: true,
        room: {
          select: {
            id: true,
            capacity: true,
            _count: { select: { bedSpaces: true } },
          },
        },
        _count: { select: { bookings: true, allocations: true } },
      },
    });
    if (!bedSpace) fail(404, "Bed space not found.");
    if (bedSpace.room.capacity <= 1) fail(409, "A room must keep at least one bed space.");
    if (bedSpace.room.capacity !== bedSpace.room._count.bedSpaces) {
      fail(409, "Room capacity and configured bed spaces do not match. Resolve the inventory before removing a bed.");
    }
    if (["RESERVED", "PAID"].includes(bedSpace.status)) {
      fail(409, "Reserved or paid bed spaces cannot be removed.");
    }
    if (bedSpace._count.bookings > 0 || bedSpace._count.allocations > 0) {
      fail(409, "This bed space has booking history and cannot be removed.");
    }

    await transaction.bedSpace.delete({ where: { id: bedSpace.id } });
    await transaction.room.update({
      where: { id: bedSpace.room.id },
      data: { capacity: { decrement: 1 } },
    });
    await writeAudit(
      transaction,
      admin,
      "BED_SPACE_REMOVED",
      "BedSpace",
      bedSpace.id,
      { roomId: bedSpace.room.id, code: bedSpace.code }
    );
  });
}

function findActiveBedSpaceBooking(transaction, bedSpaceId, organizationId) {
  const now = new Date();
  return transaction.booking.findFirst({
    where: {
      bedSpaceId,
      organizationId,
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
}

async function updateBedSpacePrice(admin, body) {
  if (!isValidId(body.bedSpaceId)) fail(400, "Choose a valid bed space.");
  const pricePaisa = parseBedSpacePrice(body.priceGhs);

  await prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`
      SELECT bs."id" FROM "BedSpace" bs
      JOIN "Room" r ON r."id" = bs."roomId"
      JOIN "Floor" f ON f."id" = r."floorId"
      JOIN "Block" b ON b."id" = f."blockId"
      JOIN "Hostel" h ON h."id" = b."hostelId"
      WHERE bs."id" = ${body.bedSpaceId}
        AND h."organizationId" = ${admin.organizationId}
      FOR UPDATE OF bs
    `;

    const bedSpace = await transaction.bedSpace.findFirst({
      where: {
        id: body.bedSpaceId,
        room: { floor: { block: { hostel: { organizationId: admin.organizationId } } } },
      },
      select: { id: true, code: true, status: true, pricePaisa: true },
    });
    if (!bedSpace) fail(404, "Bed space not found.");
    if (["RESERVED", "PAID"].includes(bedSpace.status)) {
      fail(409, "The price cannot be changed while this bed space is reserved or paid.");
    }

    const activeBooking = await findActiveBedSpaceBooking(
      transaction,
      bedSpace.id,
      admin.organizationId
    );
    if (activeBooking) fail(409, "This bed space has an active booking.");
    if (bedSpace.pricePaisa === pricePaisa) return;

    await transaction.bedSpace.update({
      where: { id: bedSpace.id },
      data: { pricePaisa },
    });
    await writeAudit(
      transaction,
      admin,
      "BED_SPACE_PRICE_UPDATED",
      "BedSpace",
      bedSpace.id,
      { code: bedSpace.code, from: bedSpace.pricePaisa, to: pricePaisa }
    );
  });
}

async function updateBedSpaceStatus(admin, body) {
  if (
    !isValidId(body.bedSpaceId) ||
    !["AVAILABLE", "MAINTENANCE", "BLOCKED"].includes(body.status)
  ) {
    fail(400, "Choose a valid bed space and status.");
  }

  await prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`
      SELECT bs."id" FROM "BedSpace" bs
      JOIN "Room" r ON r."id" = bs."roomId"
      JOIN "Floor" f ON f."id" = r."floorId"
      JOIN "Block" b ON b."id" = f."blockId"
      JOIN "Hostel" h ON h."id" = b."hostelId"
      WHERE bs."id" = ${body.bedSpaceId}
        AND h."organizationId" = ${admin.organizationId}
      FOR UPDATE OF bs
    `;

    const bedSpace = await transaction.bedSpace.findFirst({
      where: {
        id: body.bedSpaceId,
        room: { floor: { block: { hostel: { organizationId: admin.organizationId } } } },
      },
      select: { id: true, status: true },
    });
    if (!bedSpace) fail(404, "Bed space not found.");
    if (bedSpace.status === "PAID") {
      fail(409, "Resolve the payment before changing this bed space.");
    }

    const activeBooking = await findActiveBedSpaceBooking(
      transaction,
      bedSpace.id,
      admin.organizationId
    );
    if (activeBooking) {
      fail(409, "Cancel the active reservation before changing this bed space.");
    }

    if (bedSpace.status === "RESERVED") {
      await transaction.allocation.updateMany({
        where: { bedSpaceId: bedSpace.id, status: "ACTIVE" },
        data: { status: "CANCELLED" },
      });
    }

    await transaction.bedSpace.update({
      where: { id: bedSpace.id },
      data: { status: body.status },
    });
    await writeAudit(
      transaction,
      admin,
      "BED_SPACE_STATUS_UPDATED",
      "BedSpace",
      bedSpace.id,
      { from: bedSpace.status, to: body.status }
    );
  });
}

async function cancelReservation(admin, body) {
  return updateBookingStatus(admin, { bookingId: body.bookingId, status: "CANCELLED" });
}

async function updateStudentStatus(admin, body) {
  if (!isValidId(body.userId) || !["ACTIVE", "SUSPENDED"].includes(body.status)) {
    fail(400, "Choose a valid student and account status.");
  }
  if (body.userId === admin.user.id) fail(409, "You cannot suspend your own admin account.");

  await prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`
      SELECT "id" FROM "User" WHERE "id" = ${body.userId} FOR UPDATE
    `;
    const student = await transaction.user.findFirst({
      where: {
        id: body.userId,
        student: { isNot: null },
      },
      select: {
        id: true,
        status: true,
        memberships: { where: { role: "ADMIN" }, select: { id: true } },
      },
    });
    if (!student) fail(404, "Student account not found.");
    if (student.memberships.length > 0) fail(409, "Admin accounts cannot be suspended from this screen.");

    await transaction.user.update({
      where: { id: student.id },
      data: { status: body.status },
    });
    if (body.status === "SUSPENDED") {
      await transaction.authSession.deleteMany({ where: { userId: student.id } });
    }
    await writeAudit(
      transaction,
      admin,
      "STUDENT_STATUS_UPDATED",
      "User",
      student.id,
      { from: student.status, to: body.status }
    );
  });
}

async function updateMaintenanceStatus(admin, body) {
  const statuses = ["SUBMITTED", "UNDER_REVIEW", "ASSIGNED", "IN_PROGRESS", "RESOLVED", "CLOSED"];
  if (!isValidId(body.requestId) || !statuses.includes(body.status)) {
    fail(400, "Choose a valid maintenance request and status.");
  }

  await prisma.$transaction(async (transaction) => {
    const request = await transaction.maintenanceRequest.findUnique({
      where: { id: body.requestId },
      select: { id: true, roomId: true, status: true },
    });
    if (!request) fail(404, "Maintenance request not found.");

    if (request.roomId) {
      const room = await transaction.room.findFirst({
        where: {
          id: request.roomId,
          floor: { block: { hostel: { organizationId: admin.organizationId } } },
        },
        select: { id: true },
      });
      if (!room) fail(404, "Maintenance request not found.");
    }

    await transaction.maintenanceRequest.update({
      where: { id: request.id },
      data: { status: body.status },
    });
    await writeAudit(
      transaction,
      admin,
      "MAINTENANCE_STATUS_UPDATED",
      "MaintenanceRequest",
      request.id,
      { from: request.status, to: body.status }
    );
  });
}

async function createPeriod(admin, body) {
  const academicYear = typeof body.academicYear === "string" ? body.academicYear.trim() : "";
  const yearMatch = /^(\d{4})\/(\d{2})$/.exec(academicYear);
  if (!yearMatch) {
    fail(400, "Choose a valid academic year.");
  }

  const startYear = Number(yearMatch[1]);
  const endYearSuffix = Number(yearMatch[2]);
  const endYear = startYear + 1;
  if (endYearSuffix !== endYear % 100) {
    fail(400, "Choose consecutive academic years.");
  }

  const periodId = `gh-${startYear}-${String(endYear).slice(-2)}`;
  const periodName = `${startYear}/${String(endYear).slice(-2)} Academic Year`;

  await prisma.$transaction(async (transaction) => {
    const existing = await transaction.accommodationPeriod.findFirst({
      where: {
        OR: [{ id: periodId }, { name: periodName }],
      },
      select: { id: true },
    });
    if (existing) fail(409, "That academic year has already been added.");

    const period = await transaction.accommodationPeriod.create({
      data: {
        id: periodId,
        name: periodName,
        startsAt: new Date(`${startYear}-09-01T00:00:00.000Z`),
        endsAt: new Date(`${endYear}-08-31T23:59:59.999Z`),
        status: "INACTIVE",
      },
      select: { id: true },
    });
    await writeAudit(
      transaction,
      admin,
      "ACCOMMODATION_PERIOD_CREATED",
      "AccommodationPeriod",
      period.id,
      { name: periodName }
    );
  });
}

async function updatePeriodStatus(admin, body) {
  if (!isValidId(body.periodId) || !["ACTIVE", "INACTIVE"].includes(body.status)) {
    fail(400, "Choose a valid accommodation period and status.");
  }

  await prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`
      SELECT "id" FROM "AccommodationPeriod" ORDER BY "id" FOR UPDATE
    `;
    const period = await transaction.accommodationPeriod.findUnique({
      where: { id: body.periodId },
      select: { id: true, status: true, endsAt: true },
    });
    if (!period) fail(404, "Accommodation period not found.");
    if (body.status === "ACTIVE" && period.endsAt <= new Date()) {
      fail(409, "An expired accommodation period cannot be activated.");
    }

    if (body.status === "ACTIVE") {
      await transaction.accommodationPeriod.updateMany({
        where: { status: "ACTIVE", id: { not: period.id } },
        data: { status: "INACTIVE" },
      });
    }
    await transaction.accommodationPeriod.update({
      where: { id: period.id },
      data: { status: body.status },
    });
    await writeAudit(
      transaction,
      admin,
      "ACCOMMODATION_PERIOD_STATUS_UPDATED",
      "AccommodationPeriod",
      period.id,
      { from: period.status, to: body.status }
    );
  });
}

export async function POST(request) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: "Admin actions are unavailable until the database is configured." }, { status: 503 });
  }

  try {
    const admin = await getAdminContext();
    if (!admin.user) return NextResponse.json({ error: "Sign in to manage the hostel." }, { status: 401 });
    if (!admin.organizationId) {
      return NextResponse.json({ error: "You do not have administrator access." }, { status: 403 });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Enter a valid admin action." }, { status: 400 });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Enter a valid admin action." }, { status: 400 });
    }

    if (body.action === "create-room") await createRoom(admin, body);
    else if (body.action === "create-student") await createStudent(admin, body);
    else if (body.action === "update-student") await updateStudent(admin, body);
    else if (body.action === "update-bed-space-price") await updateBedSpacePrice(admin, body);
    else if (body.action === "add-bed-space") await addBedSpace(admin, body);
    else if (body.action === "remove-bed-space") await removeBedSpace(admin, body);
    else if (body.action === "bed-space-status") await updateBedSpaceStatus(admin, body);
    else if (body.action === "student-status") await updateStudentStatus(admin, body);
    else if (body.action === "maintenance-status") await updateMaintenanceStatus(admin, body);
    else if (body.action === "create-period") await createPeriod(admin, body);
    else if (body.action === "period-status") await updatePeriodStatus(admin, body);
    else return NextResponse.json({ error: "Choose a supported admin action." }, { status: 400 });

    return NextResponse.json({ message: "Admin action completed." });
  } catch (error) {
    if (error?.adminStatus) {
      return NextResponse.json({ error: error.message }, { status: error.adminStatus });
    }
    if (error?.code === "P2002") {
      return NextResponse.json(
        { error: "That email, student number, or record is already in use." },
        { status: 409 }
      );
    }
    if (error?.code === "P2034") {
      return NextResponse.json({ error: "This record changed at the same time. Refresh and try again." }, { status: 409 });
    }
    if (error?.code === "P1001" || error?.code === "P1002") {
      return NextResponse.json({ error: "The database connection timed out. Refresh and try again." }, { status: 503 });
    }
    if (error?.code === "P2021" || error?.code === "P2022") {
      return NextResponse.json({ error: "The database schema is outdated. Deploy pending migrations and try again." }, { status: 503 });
    }
    if (error?.code === "P2028") {
      return NextResponse.json({ error: "The admin action timed out. Refresh and try again." }, { status: 503 });
    }
    if (error?.code === "P2024") {
      return NextResponse.json({ error: "The database is busy. Wait a moment and try again." }, { status: 503 });
    }
    console.error("Admin action failed:", error);
    return NextResponse.json({ error: "Could not complete the admin action." }, { status: 503 });
  }
}
