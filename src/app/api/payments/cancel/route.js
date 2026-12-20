import { NextResponse } from "next/server";
import { getAuthenticatedUser, isSameOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { DIRECT_CHECKOUT_HOLD_MINUTES } from "@/lib/payment-constants";
import {
  failPaymentAttempt,
  settlePaystackPayment,
  verifyPaystackTransaction,
} from "@/lib/paystack";

export async function POST(request) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }

  let user;
  try {
    user = await getAuthenticatedUser();
  } catch (error) {
    console.error("Could not verify payment cancellation session:", error);
    return NextResponse.json({ error: "Could not verify your session." }, { status: 503 });
  }
  if (!user) {
    return NextResponse.json({ error: "Sign in before cancelling checkout." }, { status: 401 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid payment reference." }, { status: 400 });
  }
  const reference = body?.reference;
  if (typeof reference !== "string" || reference.length > 100 || !/^[a-zA-Z0-9-]+$/.test(reference)) {
    return NextResponse.json({ error: "Invalid payment reference." }, { status: 400 });
  }

  try {
    const payment = await prisma.payment.findFirst({
      where: { reference, booking: { studentId: user.id } },
      select: {
        id: true,
        reference: true,
        bookingId: true,
        amountMinor: true,
        currency: true,
        status: true,
        booking: { select: { bedSpaceId: true, status: true } },
      },
    });
    if (!payment) return NextResponse.json({ error: "Payment not found." }, { status: 404 });
    if (payment.status !== "PENDING") {
      return NextResponse.json({ error: "This payment can no longer be cancelled." }, { status: 409 });
    }

    const transactionData = await verifyPaystackTransaction(reference);
    if (transactionData.status === "success") {
      const result = await settlePaystackPayment(
        { ...payment, bedSpaceId: payment.booking.bedSpaceId },
        transactionData
      );
      if (result === "review") {
        return NextResponse.json(
          { error: "Payment completed but needs manual review. Contact support." },
          { status: 409 }
        );
      }
      return NextResponse.json({ cancelled: false, result: "success" });
    }
    if (!["failed", "abandoned"].includes(transactionData.status)) {
      const holdMessage =
        payment.booking.status === "PENDING"
          ? `Payment is still processing. The bed will remain held until the ${DIRECT_CHECKOUT_HOLD_MINUTES}-minute checkout hold expires.`
          : "Payment is still processing. Your 48-hour reservation remains active.";
      return NextResponse.json(
        { error: holdMessage },
        { status: 202 }
      );
    }

    await failPaymentAttempt(payment.id);
    const updatedPayment = await prisma.payment.findUnique({
      where: { id: payment.id },
      select: { status: true },
    });
    if (updatedPayment.status === "PAID") {
      return NextResponse.json({ error: "Payment was completed before checkout could be cancelled." }, { status: 409 });
    }
    return NextResponse.json({ cancelled: true });
  } catch (error) {
    console.error("Could not cancel the payment checkout:", error);
    return NextResponse.json({ error: "Could not cancel checkout. The payment hold will expire automatically." }, { status: 503 });
  }
}
