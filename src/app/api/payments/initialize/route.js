import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getAuthenticatedUser, isSameOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function paymentReference() {
  return `HS-PAY-${Date.now().toString(36).toUpperCase()}-${randomBytes(12).toString("hex").toUpperCase()}`;
}

export async function POST(request) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }
  if (!process.env.DATABASE_URL || !process.env.PAYSTACK_SECRET_KEY) {
    return NextResponse.json({ error: "Online payments are not configured." }, { status: 503 });
  }

  let user;
  try {
    user = await getAuthenticatedUser();
  } catch (error) {
    console.error("Could not verify payment session:", error);
    return NextResponse.json({ error: "Could not verify your session." }, { status: 503 });
  }
  if (!user) {
    return NextResponse.json({ error: "Sign in before making a payment." }, { status: 401 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Enter a valid booking reference." }, { status: 400 });
  }

  const bookingReference = body.bookingReference;
  const bedSpaceId = body.bedSpaceId;
  const customerName = typeof body.name === "string" ? body.name.trim() : "";
  const customerPhone = typeof body.phone === "string" ? body.phone.trim() : "";
  const hasBookingReference = typeof bookingReference === "string" && bookingReference.length > 0;
  if (
    customerName.length < 2 ||
    customerName.length > 161 ||
    customerPhone.length < 7 ||
    customerPhone.length > 40 ||
    !/^[+0-9(). -]+$/.test(customerPhone) ||
    customerPhone.replace(/\D/g, "").length < 7 ||
    (hasBookingReference &&
      (bookingReference.length > 80 || !/^[a-zA-Z0-9-]+$/.test(bookingReference))) ||
    (!hasBookingReference &&
      (typeof bedSpaceId !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(bedSpaceId)))
  ) {
    return NextResponse.json({ error: "Enter a valid name, phone number, and booking details." }, { status: 400 });
  }

  let payment;
  try {
    const booking = await prisma.booking.findFirst({
      where: hasBookingReference
        ? { reference: bookingReference, studentId: user.id }
        : {
            studentId: user.id,
            bedSpaceId,
            status: "RESERVED",
            expiresAt: { gt: new Date() },
          },
      select: {
        id: true,
        studentId: true,
        status: true,
        expiresAt: true,
        amountMinor: true,
        currency: true,
        bedSpace: { select: { id: true, status: true } },
      },
    });
    if (!booking) {
      return NextResponse.json(
        { error: "No active reservation for this bed space was found on your account." },
        { status: 404 }
      );
    }
    if (
      booking.status !== "RESERVED" ||
      !booking.expiresAt ||
      booking.expiresAt <= new Date() ||
      booking.bedSpace.status !== "RESERVED"
    ) {
      return NextResponse.json({ error: "This reservation is no longer active." }, { status: 409 });
    }
    if (!Number.isSafeInteger(booking.amountMinor) || booking.amountMinor <= 0 || booking.currency !== "GHS") {
      return NextResponse.json({ error: "The reservation amount is invalid." }, { status: 409 });
    }

    const nameParts = customerName.split(/\s+/);
    const firstName = nameParts.shift();
    const lastName = nameParts.join(" ") || firstName;
    await prisma.user.update({
      where: { id: booking.studentId },
      data: { firstName, lastName, phone: customerPhone },
    });

    payment = await prisma.$transaction(
      async (transaction) => {
        await transaction.$queryRaw`
          SELECT "id" FROM "Booking" WHERE "id" = ${booking.id} FOR UPDATE
        `;
        const existing = await transaction.payment.findFirst({
          where: { bookingId: booking.id, status: "PENDING" },
          orderBy: { createdAt: "desc" },
        });
        if (existing?.providerReference) {
          await transaction.payment.update({
            where: { id: existing.id },
            data: { customerName, customerPhone },
          });
          return {
            accessCode: existing.providerReference,
          };
        }
        if (existing && Date.now() - existing.createdAt.getTime() < 120000) {
          throw Object.assign(new Error("A payment session is already being prepared. Try again shortly."), {
            paymentStatus: 409,
          });
        }
        if (existing) {
          await transaction.payment.update({
            where: { id: existing.id },
            data: { status: "FAILED" },
          });
        }

        return transaction.payment.create({
          data: {
            bookingId: booking.id,
            reference: paymentReference(),
            customerName,
            customerPhone,
            amountMinor: booking.amountMinor,
            currency: booking.currency,
          },
        });
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 5000,
        timeout: 10000,
      }
    );
  } catch (error) {
    if (error?.paymentStatus) {
      return NextResponse.json({ error: error.message }, { status: error.paymentStatus });
    }
    if (error?.code === "P2034") {
      return NextResponse.json({ error: "A payment is already being prepared. Please try again." }, { status: 409 });
    }
    console.error("Could not prepare payment:", error);
    return NextResponse.json({ error: "Could not prepare the payment. Please try again." }, { status: 503 });
  }

  if (payment.accessCode) {
    return NextResponse.json({ accessCode: payment.accessCode });
  }

  try {
    const response = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: user.email,
        amount: payment.amountMinor,
        currency: payment.currency,
        reference: payment.reference,
        callback_url: new URL("/api/payments/callback", request.url).toString(),
      }),
      cache: "no-store",
    });
    const result = await response.json().catch(() => null);
    const authorizationUrl = result?.data?.authorization_url;
    const providerReference = result?.data?.reference;
    const accessCode = result?.data?.access_code;
    let checkoutUrl;
    try {
      checkoutUrl = new URL(authorizationUrl);
    } catch {
      checkoutUrl = null;
    }

    const referenceMatches = providerReference === payment.reference;
    const accessCodeIsValid =
      typeof accessCode === "string" && /^[a-zA-Z0-9_-]+$/.test(accessCode);
    const checkoutUrlIsValid =
      checkoutUrl?.protocol === "https:" &&
      checkoutUrl.hostname === "checkout.paystack.com" &&
      checkoutUrl.pathname === `/${accessCode}`;
    let rejectionReason = "";
    if (!response.ok) rejectionReason = "provider_http_error";
    else if (!result?.status) rejectionReason = "provider_rejected";
    else if (!referenceMatches) rejectionReason = "reference_mismatch";
    else if (!accessCodeIsValid) rejectionReason = "invalid_access_code";
    else if (!checkoutUrlIsValid) rejectionReason = "invalid_checkout_url";

    if (
      !response.ok ||
      !result?.status ||
      !referenceMatches ||
      !accessCodeIsValid ||
      !checkoutUrlIsValid
    ) {
      await prisma.payment.update({
        where: { id: payment.id },
        data: { status: "FAILED" },
      });
      console.error("Paystack initialization response was rejected:", {
        httpStatus: response.status,
        reason: rejectionReason,
      });
      const error =
        response.status === 401 || response.status === 403
          ? "Paystack rejected the configured key. Check that the secret key is active for this environment."
          : response.status === 400
            ? "Paystack rejected the payment details. Check the reservation and account configuration."
            : "Paystack could not start the payment. Please try again.";
      return NextResponse.json({ error }, { status: 502 });
    }

    await prisma.payment.update({
      where: { id: payment.id },
      data: { providerReference: accessCode },
    });
    return NextResponse.json({ accessCode });
  } catch (error) {
    console.error("Paystack payment initialization failed:", error);
    try {
      await prisma.payment.update({
        where: { id: payment.id },
        data: { status: "FAILED" },
      });
    } catch (updateError) {
      console.error("Could not mark the failed payment attempt:", updateError);
    }
    return NextResponse.json({ error: "Could not start the payment. Please try again." }, { status: 502 });
  }
}
