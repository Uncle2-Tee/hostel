import { prisma } from "@/lib/prisma";
import { compareRoomNumbers } from "@/lib/room-order";

async function getPeriods() {
  return prisma.accommodationPeriod.findMany({
    select: { id: true, name: true, startsAt: true, endsAt: true, status: true },
    orderBy: { startsAt: "desc" },
  });
}

async function getRooms(organizationId, includeDetails = false) {
  const rooms = await prisma.room.findMany({
    where: { floor: { block: { hostel: { organizationId } } } },
    select: {
      id: true,
      number: true,
      capacity: true,
      operationalStatus: true,
      category: { select: { name: true } },
      floor: {
        select: {
          number: true,
          block: { select: { name: true } },
        },
      },
      bedSpaces: {
        select: { id: true, code: true, status: true, pricePaisa: true },
        orderBy: { code: "asc" },
      },
      ...(includeDetails
        ? {
            description: true,
            images: {
              select: { id: true, url: true, position: true },
              orderBy: { position: "asc" },
              take: 10,
            },
          }
        : {}),
    },
    orderBy: { number: "asc" },
  });

  return rooms
    .map(({ floor, ...room }) => ({
      ...room,
      blockName: floor.block.name,
      floorNumber: floor.number,
    }))
    .sort(
      (left, right) =>
        left.blockName.localeCompare(right.blockName, undefined, { numeric: true }) ||
        left.floorNumber - right.floorNumber ||
        compareRoomNumbers(left.number, right.number)
    );
}

async function getRoomCreationOptions(organizationId) {
  const [floors, categories] = await Promise.all([
    prisma.floor.findMany({
      where: { block: { hostel: { organizationId } } },
      select: {
        id: true,
        number: true,
        block: {
          select: {
            name: true,
            hostel: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: [{ block: { hostel: { name: "asc" } } }, { number: "asc" }],
    }),
    prisma.roomCategory.findMany({
      where: { hostel: { organizationId } },
      select: { id: true, name: true, hostelId: true },
      orderBy: { name: "asc" },
    }),
  ]);

  return {
    floors: floors.map((floor) => ({
      id: floor.id,
      number: floor.number,
      blockName: floor.block.name,
      hostelId: floor.block.hostel.id,
      hostelName: floor.block.hostel.name,
    })),
    categories,
  };
}

function getBookings(organizationId, periodId, take) {
  return prisma.booking.findMany({
    where: {
      organizationId,
      ...(periodId ? { accommodationPeriodId: periodId } : {}),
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
    select: {
      id: true,
      reference: true,
      status: true,
      amountMinor: true,
      currency: true,
      expiresAt: true,
      createdAt: true,
      accommodationPeriodId: true,
      student: { select: { firstName: true, lastName: true, email: true } },
      bedSpace: {
        select: { id: true, code: true, room: { select: { number: true } } },
      },
      period: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
    ...(take ? { take } : {}),
  });
}

async function getStudents(organizationId) {
  const students = await prisma.user.findMany({
    where: { student: { isNot: null } },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
      status: true,
      createdAt: true,
      student: {
        select: {
          studentNumber: true,
          institution: true,
          programme: true,
          academicLevel: true,
        },
      },
      memberships: {
        where: { organizationId, role: "ADMIN" },
        select: { id: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return students.map(({ memberships, ...student }) => ({
    ...student,
    isAdmin: memberships.length > 0,
  }));
}

async function getResidentStudents(organizationId) {
  const students = await prisma.user.findMany({
    where: {
      student: { isNot: null },
      bookings: {
        some: {
          organizationId,
          allocation: { is: { status: "ACTIVE" } },
          payments: { some: { status: "PAID" } },
        },
      },
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
      status: true,
      student: {
        select: {
          studentNumber: true,
          institution: true,
          programme: true,
          academicLevel: true,
        },
      },
      memberships: {
        where: { organizationId, role: "ADMIN" },
        select: { id: true },
      },
      bookings: {
        where: {
          organizationId,
          allocation: { is: { status: "ACTIVE" } },
          payments: { some: { status: "PAID" } },
        },
        select: {
          reference: true,
          amountMinor: true,
          period: { select: { name: true } },
          bedSpace: {
            select: {
              code: true,
              room: { select: { number: true } },
            },
          },
          allocation: { select: { allocatedAt: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
    orderBy: { lastName: "asc" },
  });

  return students.flatMap(({ memberships, bookings, ...student }) => {
    const currentStay = bookings[0];
    if (!currentStay) return [];
    return [{
      ...student,
      isAdmin: memberships.length > 0,
      currentStay,
    }];
  });
}

async function getPayments(organizationId, periodId) {
  return prisma.payment.findMany({
    where: {
      booking: {
        organizationId,
        ...(periodId ? { accommodationPeriodId: periodId } : {}),
      },
    },
    select: {
      id: true,
      reference: true,
      status: true,
      customerName: true,
      customerPhone: true,
      amountMinor: true,
      currency: true,
      createdAt: true,
      booking: {
        select: {
          reference: true,
          student: {
            select: {
              firstName: true,
              lastName: true,
              email: true,
              phone: true,
              student: {
                select: {
                  studentNumber: true,
                },
              },
            },
          },
          bedSpace: {
            select: {
              code: true,
              room: { select: { number: true } },
            },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

async function getAssignableBedSpaces(organizationId) {
  const bedSpaces = await prisma.bedSpace.findMany({
    where: {
      status: "AVAILABLE",
      room: {
        operationalStatus: "ACTIVE",
        floor: { block: { hostel: { organizationId } } },
      },
    },
    select: {
      id: true,
      code: true,
      pricePaisa: true,
      room: { select: { number: true } },
    },
    orderBy: [{ room: { number: "asc" } }, { code: "asc" }],
  });

  return bedSpaces.map(({ room, ...bedSpace }) => ({
    ...bedSpace,
    roomNumber: room.number,
  }));
}

async function getDashboardCounts(organizationId, requestedPeriodId) {
  const requestedPeriodParameter = requestedPeriodId ?? null;
  const now = new Date();
  const [counts] = await prisma.$queryRaw`
    WITH selected_period AS (
      SELECT (
        SELECT ap."id"
        FROM "AccommodationPeriod" ap
        ORDER BY
          CASE
            WHEN ${requestedPeriodParameter}::text IS NOT NULL
              AND ap."id" = ${requestedPeriodParameter} THEN 0
            WHEN ap."status" = 'ACTIVE' THEN 1
            ELSE 2
          END,
          ap."startsAt" DESC
        LIMIT 1
      ) AS "id"
    ),
    organization_rooms AS (
      SELECT r."id", r."capacity"
      FROM "Room" r
      INNER JOIN "Floor" f ON f."id" = r."floorId"
      INNER JOIN "Block" bl ON bl."id" = f."blockId"
      INNER JOIN "Hostel" h ON h."id" = bl."hostelId"
      WHERE h."organizationId" = ${organizationId}
    ),
    active_bed_spaces AS (
      SELECT DISTINCT b."bedSpaceId"
      FROM "Booking" b
      WHERE b."organizationId" = ${organizationId}
        AND (
          b."status" = 'CONFIRMED'
          OR (
            b."status" IN ('PENDING', 'RESERVED')
            AND b."expiresAt" > ${now}
          )
          OR (
            b."status" IN ('PENDING', 'RESERVED')
            AND EXISTS (
              SELECT 1
              FROM "Payment" p
              WHERE p."bookingId" = b."id"
                AND p."status" IN ('PAID', 'PARTIALLY_PAID')
            )
          )
        )
    ),
    paid_bed_spaces AS (
      SELECT DISTINCT b."bedSpaceId"
      FROM "Booking" b
      INNER JOIN "Allocation" a
        ON a."bookingId" = b."id"
        AND a."bedSpaceId" = b."bedSpaceId"
        AND a."status" = 'ACTIVE'
      WHERE b."organizationId" = ${organizationId}
        AND b."status" = 'CONFIRMED'
        AND EXISTS (
          SELECT 1
          FROM "Payment" p
          WHERE p."bookingId" = b."id"
            AND p."status" = 'PAID'
        )
    ),
    room_counts AS (
      SELECT COUNT(*)::int AS "rooms", COALESCE(SUM("capacity"), 0)::int AS "capacity"
      FROM organization_rooms
    ),
    bed_space_counts AS (
      SELECT
        COUNT(*) FILTER (
          WHERE bs."status" IN ('AVAILABLE', 'RESERVED', 'PAID')
            AND active."bedSpaceId" IS NULL
        )::int AS "availableSpaces",
        COUNT(*) FILTER (
          WHERE bs."status" IN ('AVAILABLE', 'RESERVED', 'PAID')
            AND active."bedSpaceId" IS NOT NULL
            AND paid."bedSpaceId" IS NULL
        )::int AS "reservedSpaces",
        COUNT(*) FILTER (
          WHERE bs."status" IN ('AVAILABLE', 'RESERVED', 'PAID')
            AND paid."bedSpaceId" IS NOT NULL
        )::int AS "paidSpaces"
      FROM "BedSpace" bs
      INNER JOIN organization_rooms r ON r."id" = bs."roomId"
      LEFT JOIN active_bed_spaces active ON active."bedSpaceId" = bs."id"
      LEFT JOIN paid_bed_spaces paid ON paid."bedSpaceId" = bs."id"
    )
    SELECT
      (SELECT "rooms" FROM room_counts) AS "rooms",
      (SELECT "capacity" FROM room_counts) AS "capacity",
      (SELECT "availableSpaces" FROM bed_space_counts) AS "availableSpaces",
      (SELECT "reservedSpaces" FROM bed_space_counts) AS "reservedSpaces",
      (SELECT "paidSpaces" FROM bed_space_counts) AS "paidSpaces",
      (
        SELECT COUNT(*)::int
        FROM "Booking" b
        CROSS JOIN selected_period sp
        WHERE b."organizationId" = ${organizationId}
          AND (sp."id" IS NULL OR b."accommodationPeriodId" = sp."id")
          AND b."status" IN ('RESERVED', 'CONFIRMED')
      ) AS "activeBookings",
      (
        SELECT COUNT(DISTINCT b."studentId")::int
        FROM "Booking" b
        INNER JOIN "StudentProfile" sp ON sp."userId" = b."studentId"
        CROSS JOIN selected_period selected
        WHERE b."organizationId" = ${organizationId}
          AND (selected."id" IS NULL OR b."accommodationPeriodId" = selected."id")
      ) AS "studentCount",
      (
        SELECT COUNT(*) FILTER (WHERE p."status" = 'PAID')::int
        FROM "Payment" p
        INNER JOIN "Booking" b ON b."id" = p."bookingId"
        CROSS JOIN selected_period sp
        WHERE b."organizationId" = ${organizationId}
          AND (sp."id" IS NULL OR b."accommodationPeriodId" = sp."id")
      ) AS "paidPaymentCount",
      (
        SELECT COALESCE(SUM(p."amountMinor") FILTER (WHERE p."status" = 'PAID'), 0)
        FROM "Payment" p
        INNER JOIN "Booking" b ON b."id" = p."bookingId"
        CROSS JOIN selected_period sp
        WHERE b."organizationId" = ${organizationId}
          AND (sp."id" IS NULL OR b."accommodationPeriodId" = sp."id")
      ) AS "paidAmountMinor",
      (
        SELECT COUNT(*) FILTER (
          WHERE p."status" IN ('PENDING', 'PARTIALLY_PAID', 'OVERDUE')
        )::int
        FROM "Payment" p
        INNER JOIN "Booking" b ON b."id" = p."bookingId"
        CROSS JOIN selected_period sp
        WHERE b."organizationId" = ${organizationId}
          AND (sp."id" IS NULL OR b."accommodationPeriodId" = sp."id")
      ) AS "openPaymentCount",
      (
        SELECT COUNT(*)::int
        FROM "MaintenanceRequest" mr
        WHERE mr."status" NOT IN ('RESOLVED', 'CLOSED')
          AND (
            mr."roomId" IS NULL
            OR EXISTS (
              SELECT 1
              FROM "Room" r
              INNER JOIN "Floor" f ON f."id" = r."floorId"
              INNER JOIN "Block" bl ON bl."id" = f."blockId"
              INNER JOIN "Hostel" h ON h."id" = bl."hostelId"
              WHERE r."id" = mr."roomId"
                AND h."organizationId" = ${organizationId}
            )
          )
      ) AS "openMaintenance"
  `;

  return counts;
}

export async function getAdminDashboardData(admin, requestedPeriodId) {
  const organizationId = admin.organizationId;
  const [periods, counts] = await Promise.all([
    getPeriods(),
    getDashboardCounts(organizationId, requestedPeriodId),
  ]);
  const selectedPeriod =
    periods.find((period) => period.id === requestedPeriodId) ??
    periods.find((period) => period.status === "ACTIVE") ??
    periods[0] ??
    null;
  const periodId = selectedPeriod?.id;

  return {
    admin: { firstName: admin.user.firstName, lastName: admin.user.lastName },
    organizationName: admin.organizationName,
    selectedPeriodId: periodId ?? "",
    selectedPeriodName: selectedPeriod?.name ?? "",
    stats: {
      rooms: counts.rooms,
      capacity: counts.capacity,
      availableSpaces: counts.availableSpaces,
      reservedSpaces: counts.reservedSpaces,
      paidSpaces: counts.paidSpaces,
      students: counts.studentCount,
      activeBookings: counts.activeBookings,
      openPaymentCount: counts.openPaymentCount,
      paidPaymentCount: counts.paidPaymentCount,
      paidAmountMinor: Number(counts.paidAmountMinor),
      openMaintenance: counts.openMaintenance,
    },
    periods,
  };
}

export async function getAdminDashboardSectionData(admin, requestedPeriodId, section, includeStudents = false) {
  const organizationId = admin.organizationId;
  const periodId = requestedPeriodId || undefined;

  if (section === "rooms") {
    const [rooms, roomOptions] = await Promise.all([
      getRooms(organizationId, true),
      getRoomCreationOptions(organizationId),
    ]);
    return { rooms, roomOptions };
  }

  if (section === "students") {
    return { residentStudents: await getResidentStudents(organizationId) };
  }

  if (section === "bookings") {
    const [bookings, students] = await Promise.all([
      getBookings(organizationId, periodId),
      includeStudents ? getStudents(organizationId) : Promise.resolve(null),
    ]);
    return {
      bookings,
      ...(students ? { students } : {}),
    };
  }

  if (section === "payments") {
    return { payments: await getPayments(organizationId, periodId) };
  }

  if (section === "maintenance") {
    const rooms = await prisma.room.findMany({
      where: { floor: { block: { hostel: { organizationId } } } },
      select: { id: true, number: true },
    });
    const roomNumbers = new Map(rooms.map((room) => [room.id, room.number]));
    const requests = await prisma.maintenanceRequest.findMany({
      where: {
        OR: [
          { roomId: { in: rooms.map((room) => room.id) } },
          { roomId: null },
        ],
      },
      select: {
        id: true,
        roomId: true,
        requesterName: true,
        title: true,
        description: true,
        status: true,
        priority: true,
        createdAt: true,
        student: {
          select: { firstName: true, lastName: true, email: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    return {
      maintenanceRequests: requests.map(({ roomId, ...request }) => ({
        ...request,
        room: { number: roomNumbers.get(roomId) },
      })),
    };
  }

  return {};
}
