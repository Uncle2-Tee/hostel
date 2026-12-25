import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

const globalForReservations = globalThis;

async function expireExpiredBookings() {
  return prisma.$transaction(
    async (transaction) => {
      const now = new Date();
      const bedSpaces = await transaction.$queryRaw`
        SELECT bs."id"
        FROM "BedSpace" bs
        WHERE bs."status" = 'RESERVED'
          AND EXISTS (
            SELECT 1 FROM "Booking" b
            WHERE b."bedSpaceId" = bs."id"
              AND b."status" IN ('PENDING', 'RESERVED')
              AND b."expiresAt" <= ${now}
              AND NOT EXISTS (
                SELECT 1 FROM "Payment" p
                WHERE p."bookingId" = b."id"
                  AND p."status" IN ('PAID', 'PARTIALLY_PAID')
              )
          )
        ORDER BY bs."id"
        FOR UPDATE
      `;

      if (bedSpaces.length === 0) return 0;

      const bedSpaceIds = bedSpaces.map(({ id }) => id);
      const expired = await transaction.booking.updateMany({
        where: {
          bedSpaceId: { in: bedSpaceIds },
          status: { in: ["PENDING", "RESERVED"] },
          expiresAt: { lte: now },
          payments: { none: { status: { in: ["PAID", "PARTIALLY_PAID"] } } },
        },
        data: { status: "EXPIRED" },
      });

      await transaction.bedSpace.updateMany({
        where: {
          id: { in: bedSpaceIds },
          status: "RESERVED",
          bookings: {
            none: {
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
          },
        },
        data: { status: "AVAILABLE" },
      });

      return expired.count;
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      maxWait: 15000,
      timeout: 20000,
    }
  );
}

async function expireExpiredBookingsWithRetry() {
  try {
    return await expireExpiredBookings();
  } catch (error) {
    if (error?.code !== "P2034") throw error;
    return expireExpiredBookings();
  }
}

export function expireReservations() {
  if (!globalForReservations.reservationExpirationRequest) {
    globalForReservations.reservationExpirationRequest =
      expireExpiredBookingsWithRetry().finally(() => {
        globalForReservations.reservationExpirationRequest = undefined;
      });
  }
  return globalForReservations.reservationExpirationRequest;
}
