import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export async function verifyPaystackTransaction(reference) {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey) throw new Error("Online payments are not configured.");

  const response = await fetch(
    `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
    {
      headers: { Authorization: `Bearer ${secretKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    }
  );
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.status || !result.data) {
    throw new Error("Could not verify the payment with Paystack.");
  }
  return result.data;
}

export async function failPaymentAttempt(paymentId) {
  return prisma.$transaction(
    async (transaction) => {
      const initialPayment = await transaction.payment.findUnique({
        where: { id: paymentId },
        select: {
          id: true,
          bookingId: true,
          status: true,
          booking: { select: { bedSpaceId: true } },
        },
      });
      if (!initialPayment || initialPayment.status === "PAID") return false;

      await transaction.$queryRaw`
        SELECT "id" FROM "BedSpace" WHERE "id" = ${initialPayment.booking.bedSpaceId} FOR UPDATE
      `;
      await transaction.$queryRaw`
        SELECT "id" FROM "Booking" WHERE "id" = ${initialPayment.bookingId} FOR UPDATE
      `;

      const payment = await transaction.payment.findUnique({
        where: { id: paymentId },
        select: { status: true },
      });
      if (payment.status === "PAID") return false;

      await transaction.payment.update({
        where: { id: paymentId },
        data: { status: "FAILED" },
      });

      const booking = await transaction.booking.findUnique({
        where: { id: initialPayment.bookingId },
        select: { status: true, bedSpaceId: true },
      });
      if (booking.status !== "PENDING") return false;

      const otherPendingPayment = await transaction.payment.findFirst({
        where: {
          bookingId: initialPayment.bookingId,
          id: { not: paymentId },
          status: "PENDING",
        },
        select: { id: true },
      });
      if (otherPendingPayment) return false;

      await transaction.booking.update({
        where: { id: initialPayment.bookingId },
        data: { status: "CANCELLED", expiresAt: null },
      });

      const activeBooking = await transaction.booking.findFirst({
        where: {
          bedSpaceId: booking.bedSpaceId,
          id: { not: initialPayment.bookingId },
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
          where: { id: booking.bedSpaceId, status: "RESERVED" },
          data: { status: "AVAILABLE" },
        });
      }

      return true;
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      maxWait: 5000,
      timeout: 10000,
    }
  );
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
        SELECT "id" FROM "BedSpace" WHERE "id" = ${payment.bedSpaceId} FOR UPDATE
      `;
      await transaction.$queryRaw`
        SELECT "id" FROM "Booking" WHERE "id" = ${payment.bookingId} FOR UPDATE
      `;

      const currentPayment = await transaction.payment.findUnique({
        where: { id: payment.id },
        select: { status: true },
      });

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
      if (currentPayment.status === "PAID") {
        return booking.status === "CONFIRMED" &&
          booking.allocation?.status === "ACTIVE" &&
          booking.allocation.bedSpaceId === booking.bedSpaceId
          ? "success"
          : "review";
      }

      const now = new Date();
      const isActiveReservation =
        ["PENDING", "RESERVED"].includes(booking.status) &&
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
