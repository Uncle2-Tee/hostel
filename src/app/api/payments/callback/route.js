import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { failPaymentAttempt, settlePaystackPayment, verifyPaystackTransaction } from "@/lib/paystack";

function redirectToResult(request, result, reference) {
  const url = new URL(`/payment/status?result=${result}`, request.url);
  if (reference) url.searchParams.set("reference", reference);
  return NextResponse.redirect(url, 303);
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
        booking: {
          select: {
            bedSpaceId: true,
            status: true,
            allocation: { select: { status: true, bedSpaceId: true } },
          },
        },
      },
    });
    if (!payment) return redirectToResult(request, "failed", reference);
    if (payment.status === "PAID") {
      const isAllocated =
        payment.booking.status === "CONFIRMED" &&
        payment.booking.allocation?.status === "ACTIVE" &&
        payment.booking.allocation.bedSpaceId === payment.booking.bedSpaceId;
      return redirectToResult(request, isAllocated ? "success" : "review", reference);
    }

    const transactionData = await verifyPaystackTransaction(reference);
    if (transactionData.status !== "success") {
      if (["failed", "abandoned"].includes(transactionData.status)) {
        await failPaymentAttempt(payment.id);
        return redirectToResult(request, "failed", reference);
      }
      return redirectToResult(request, "pending", reference);
    }

    const result = await settlePaystackPayment(
      { ...payment, bedSpaceId: payment.booking.bedSpaceId },
      transactionData
    );
    return redirectToResult(request, result, reference);
  } catch (error) {
    console.error("Could not verify the Paystack callback:", error);
    return redirectToResult(request, "pending", reference);
  }
}
