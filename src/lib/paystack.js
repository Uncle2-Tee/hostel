import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export async function verifyPaystackTransaction(reference) {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey) throw new Error("Online payments are not configured.");

  const response = await fetch(
    `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
    { headers: { Authorization: `Bearer ${secretKey}` }, cache: "no-store" }
  );
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.status || !result.data) {
    throw new Error("Could not verify the payment with Paystack.");
  }
  return result.data;
}

export async function settlePaystackPayment(payment, transactionData) {
  if (
    transactionData.reference !== payment.reference ||
    transactionData.amount !== payment.amountMinor ||
    transactionData.currency !== payment.currency
  ) {
    return "review";
  }

  return prisma.$transaction(
    async (transaction) => {
      await transaction.$queryRaw`
        SELECT "id" FROM "Booking" WHERE "id" = ${payment.bookingId} FOR UPDATE
      `;
      await transaction.$queryRaw`
        SELECT "id" FROM "BedSpace" WHERE "id" = ${payment.bedSpaceId} FOR UPDATE
      `;

      const currentPayment = await transaction.payment.findUnique({
        where: { id: payment.id },
        select: { status: true },
      });
      if (currentPayment.status === "PAID") return "success";

      const booking = await transaction.booking.findUnique({
        where: { id: payment.bookingId },
        select: {
          status: true,
          expiresAt: true,
          bedSpaceId: true,
          bedSpace: { select: { status: true } },
          allocation: { select: { id: true, status: true, bedSpaceId: true } },
        },
      });
      const now = new Date();
      const isActiveReservation =
        booking.status === "RESERVED" &&
        booking.expiresAt > now &&
        booking.bedSpace.status === "RESERVED" &&
        !booking.allocation;
      const isConfirmedAllocation =
        booking.status === "CONFIRMED" &&
        booking.allocation?.status === "ACTIVE" &&
        booking.allocation.bedSpaceId === booking.bedSpaceId &&
        ["RESERVED", "PAID"].includes(booking.bedSpace.status);

      await transaction.payment.update({
        where: { id: payment.id },
        data: {
          status: "PAID",
          providerReference: transactionData.reference,
          verifiedAt: now,
        },
      });

      if (!isActiveReservation && !isConfirmedAllocation) return "review";

      await transaction.booking.update({
        where: { id: payment.bookingId },
        data: { status: "CONFIRMED", expiresAt: null },
      });
      await transaction.bedSpace.update({
        where: { id: payment.bedSpaceId },
        data: { status: "PAID" },
      });
      if (isActiveReservation) {
        await transaction.allocation.create({
          data: {
            bookingId: payment.bookingId,
            bedSpaceId: payment.bedSpaceId,
            status: "ACTIVE",
          },
        });
      }

      return "success";
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      maxWait: 5000,
      timeout: 10000,
    }
  );
}
