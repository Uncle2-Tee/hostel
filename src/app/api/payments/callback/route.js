import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { settlePaystackPayment, verifyPaystackTransaction } from "@/lib/paystack";

function redirectToResult(request, result) {
  return NextResponse.redirect(new URL(`/payment/status?result=${result}`, request.url), 303);
}

export async function GET(request) {
  const params = new URL(request.url).searchParams;
  const reference = params.get("reference") ?? params.get("trxref");
  if (!reference || reference.length > 100 || !/^[a-zA-Z0-9-]+$/.test(reference)) {
    return redirectToResult(request, "failed");
  }

  try {
    const payment = await prisma.payment.findUnique({
      where: { reference },
      select: {
        id: true,
        reference: true,
        bookingId: true,
        amountMinor: true,
        currency: true,
        status: true,
        booking: { select: { bedSpaceId: true } },
      },
    });
    if (!payment) return redirectToResult(request, "failed");
    if (payment.status === "PAID") return redirectToResult(request, "success");

    const transactionData = await verifyPaystackTransaction(reference);
    if (transactionData.status !== "success") {
      if (["failed", "abandoned"].includes(transactionData.status)) {
        await prisma.payment.update({
          where: { id: payment.id },
          data: { status: "FAILED" },
        });
        return redirectToResult(request, "failed");
      }
      return redirectToResult(request, "pending");
    }

    const result = await settlePaystackPayment(
      { ...payment, bedSpaceId: payment.booking.bedSpaceId },
      transactionData
    );
    return redirectToResult(request, result);
  } catch (error) {
    console.error("Could not verify the Paystack callback:", error);
    return redirectToResult(request, "pending");
  }
}
