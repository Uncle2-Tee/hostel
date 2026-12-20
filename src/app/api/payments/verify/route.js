import { NextResponse } from "next/server";
import { getAuthenticatedUser, isSameOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { failPaymentAttempt, settlePaystackPayment, verifyPaystackTransaction } from "@/lib/paystack";

export async function POST(request) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }

  let user;
  try {
    user = await getAuthenticatedUser();
  } catch (error) {
    console.error("Could not verify payment session:", error);
    return NextResponse.json({ error: "Could not verify your session." }, { status: 503 });
  }
  if (!user) {
    return NextResponse.json({ error: "Sign in before verifying a payment." }, { status: 401 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid payment reference." }, { status: 400 });
  }

  const reference = body.reference;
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
        booking: {
          select: {
            bedSpaceId: true,
            status: true,
            allocation: { select: { status: true, bedSpaceId: true } },
          },
        },
      },
    });
    if (!payment) {
      return NextResponse.json({ error: "Payment not found." }, { status: 404 });
    }
    if (payment.status === "PAID") {
      const isAllocated =
        payment.booking.status === "CONFIRMED" &&
        payment.booking.allocation?.status === "ACTIVE" &&
        payment.booking.allocation.bedSpaceId === payment.booking.bedSpaceId;
      return NextResponse.json({ result: isAllocated ? "success" : "review" });
    }

    const transactionData = await verifyPaystackTransaction(reference);
    if (transactionData.status !== "success") {
      if (["failed", "abandoned"].includes(transactionData.status)) {
        await failPaymentAttempt(payment.id);
        return NextResponse.json({ result: "failed" });
      }
      return NextResponse.json({ result: "pending" }, { status: 202 });
    }

    const result = await settlePaystackPayment(
      { ...payment, bedSpaceId: payment.booking.bedSpaceId },
      transactionData
    );
    if (result === "review") {
      console.error("A verified inline Paystack payment requires manual reservation review:", payment.id);
      return NextResponse.json(
        {
          result: "review",
          error: "Payment received, but the reservation needs review. Please contact support.",
        },
        { status: 409 }
      );
    }
    return NextResponse.json({ result });
  } catch (error) {
    console.error("Could not verify the inline Paystack payment:", error);
    return NextResponse.json({ error: "Could not verify the payment yet. Please check your payment status shortly." }, { status: 503 });
  }
}
