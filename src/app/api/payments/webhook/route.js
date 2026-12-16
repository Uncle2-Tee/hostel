import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { settlePaystackPayment } from "@/lib/paystack";

function isValidSignature(body, signature, secretKey) {
  if (typeof signature !== "string" || !/^[a-f0-9]{128}$/i.test(signature)) return false;
  const expected = createHmac("sha512", secretKey).update(body).digest();
  const received = Buffer.from(signature, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export async function POST(request) {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey) {
    return NextResponse.json({ error: "Payment webhook is not configured." }, { status: 503 });
  }

  const rawBody = await request.text();
  if (!isValidSignature(rawBody, request.headers.get("x-paystack-signature"), secretKey)) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid webhook payload." }, { status: 400 });
  }

  if (event.event !== "charge.success") {
    return NextResponse.json({ received: true });
  }

  const reference = event.data?.reference;
  if (typeof reference !== "string" || !/^[a-zA-Z0-9-]{1,100}$/.test(reference)) {
    return NextResponse.json({ error: "Invalid payment reference." }, { status: 400 });
  }
  if (event.data.status !== "success") {
    return NextResponse.json({ error: "Payment event is not successful." }, { status: 400 });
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
    if (!payment) {
      console.error("Paystack webhook references an unknown payment.");
      return NextResponse.json({ error: "Payment not found." }, { status: 404 });
    }
    if (payment.status === "PAID") return NextResponse.json({ received: true });

    const result = await settlePaystackPayment(
      { ...payment, bedSpaceId: payment.booking.bedSpaceId },
      event.data
    );
    if (result === "review") {
      console.error("A verified Paystack payment requires manual reservation review:", payment.id);
    }
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("Could not process the Paystack webhook:", error);
    return NextResponse.json({ error: "Could not process the payment event." }, { status: 503 });
  }
}
