import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export async function expireReservations() {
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
              AND b."status" = 'RESERVED'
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

      let expiredCount = 0;
      for (const bedSpace of bedSpaces) {
        const expired = await transaction.booking.updateMany({
          where: {
            bedSpaceId: bedSpace.id,
            status: "RESERVED",
            expiresAt: { lte: now },
            payments: { none: { status: { in: ["PAID", "PARTIALLY_PAID"] } } },
          },
          data: { status: "EXPIRED" },
        });
        expiredCount += expired.count;

        const active = await transaction.booking.findFirst({
          where: {
            bedSpaceId: bedSpace.id,
            OR: [
              { status: "CONFIRMED" },
              { status: "RESERVED", expiresAt: { gt: now } },
              {
                status: "RESERVED",
                payments: { some: { status: { in: ["PAID", "PARTIALLY_PAID"] } } },
              },
            ],
          },
          select: { id: true },
        });
        if (!active) {
          await transaction.bedSpace.updateMany({
            where: { id: bedSpace.id, status: "RESERVED" },
            data: { status: "AVAILABLE" },
          });
        }
      }

      return expiredCount;
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      maxWait: 5000,
      timeout: 20000,
    }
  );
}
