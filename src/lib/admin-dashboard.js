import { expireReservations } from "@/lib/reservations";
import { prisma } from "@/lib/prisma";

export async function getAdminDashboardData(admin, requestedPeriodId) {
  await expireReservations();
  const organizationId = admin.organizationId;
  const periods = await prisma.accommodationPeriod.findMany({
    select: { id: true, name: true, startsAt: true, endsAt: true, status: true },
    orderBy: { startsAt: "desc" },
  });
  const selectedPeriod =
    periods.find((period) => period.id === requestedPeriodId) ??
    periods.find((period) => period.status === "ACTIVE") ??
    periods[0] ??
    null;
  const periodFilter = selectedPeriod ? { accommodationPeriodId: selectedPeriod.id } : {};
  const rooms = await prisma.room.findMany({
    where: { floor: { block: { hostel: { organizationId } } } },
    select: {
      id: true,
      number: true,
      capacity: true,
      operationalStatus: true,
      category: { select: { name: true } },
      bedSpaces: {
        select: { id: true, code: true, status: true, pricePaisa: true },
        orderBy: { code: "asc" },
      },
    },
    orderBy: { number: "asc" },
  });
  const roomIds = rooms.map((room) => room.id);
  const [
    bookings,
    students,
    payments,
    paymentSummary,
    openPaymentCount,
    maintenanceRequestsWithRoomIds,
    openMaintenance,
    activeBookings,
    studentCount,
  ] = await Promise.all([
    prisma.booking.findMany({
      where: { organizationId, ...periodFilter },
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
    }),
    prisma.user.findMany({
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
    }),
    prisma.payment.findMany({
      where: { booking: { organizationId, ...periodFilter } },
      select: {
        id: true,
        reference: true,
        status: true,
        amountMinor: true,
        currency: true,
        createdAt: true,
        booking: {
          select: {
            reference: true,
            student: { select: { firstName: true, lastName: true } },
            bedSpace: { select: { room: { select: { number: true } } } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.payment.aggregate({
      where: { booking: { organizationId, ...periodFilter }, status: "PAID" },
      _sum: { amountMinor: true },
      _count: { _all: true },
    }),
    prisma.payment.count({
      where: {
        booking: { organizationId, ...periodFilter },
        status: { in: ["PENDING", "PARTIALLY_PAID", "OVERDUE"] },
      },
    }),
    prisma.maintenanceRequest.findMany({
      where: { roomId: { in: roomIds } },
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
    }),
    prisma.maintenanceRequest.count({
      where: {
        roomId: { in: roomIds },
        status: { notIn: ["RESOLVED", "CLOSED"] },
      },
    }),
    prisma.booking.count({
      where: {
        organizationId,
        ...periodFilter,
        status: { in: ["RESERVED", "CONFIRMED"] },
      },
    }),
    prisma.user.count({
      where: {
        student: { isNot: null },
        ...(selectedPeriod
          ? {
              bookings: {
                some: {
                  organizationId,
                  accommodationPeriodId: selectedPeriod.id,
                },
              },
            }
          : {}),
      },
    }),
  ]);

  const roomNumbers = new Map(rooms.map((room) => [room.id, room.number]));
  const maintenanceRequests = maintenanceRequestsWithRoomIds.map(({ roomId, ...request }) => ({
    ...request,
    room: { number: roomNumbers.get(roomId) },
  }));
  const bedSpaces = rooms.flatMap((room) => room.bedSpaces);
  const availableSpaces = bedSpaces.filter((bedSpace) => bedSpace.status === "AVAILABLE").length;
  const reservedSpaces = bedSpaces.filter((bedSpace) => bedSpace.status === "RESERVED").length;
  const paidSpaces = bedSpaces.filter((bedSpace) => bedSpace.status === "PAID").length;

  return {
    admin: { firstName: admin.user.firstName, lastName: admin.user.lastName },
    organizationName: admin.organizationName,
    selectedPeriodId: selectedPeriod?.id ?? "",
    selectedPeriodName: selectedPeriod?.name ?? "",
    stats: {
      rooms: rooms.length,
      capacity: rooms.reduce((total, room) => total + room.capacity, 0),
      availableSpaces,
      reservedSpaces,
      paidSpaces,
      students: studentCount,
      activeBookings,
      openPaymentCount,
      paidPaymentCount: paymentSummary._count._all,
      paidAmountMinor: paymentSummary._sum.amountMinor ?? 0,
      openMaintenance,
    },
    rooms,
    bookings,
    students: students.map(({ memberships, ...student }) => ({
      ...student,
      isAdmin: memberships.length > 0,
    })),
    payments,
    maintenanceRequests,
    periods,
  };
}
