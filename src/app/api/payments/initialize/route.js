import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getAuthenticatedUser, isSameOrigin } from "@/lib/auth";
import { resolveBedSpaceId } from "@/lib/bed-space";
import { createBookingReference } from "@/lib/booking-reference";
import { prisma } from "@/lib/prisma";
import { DIRECT_CHECKOUT_HOLD_MS, DIRECT_CHECKOUT_HOLD_MINUTES } from "@/lib/payment-constants";
import { failPaymentAttempt } from "@/lib/paystack";

function paymentReference() {
  return `TBH-${randomBytes(10).toString("hex").toUpperCase()}`;
}

function isValidPaystackEmail(value) {
  if (typeof value !== "string") return false;
  const email = value.trim();
  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) return false;
  const topLevelDomain = email.split("@")[1].split(".").pop().toLowerCase();
  return !["local", "localhost", "test", "invalid", "example"].includes(topLevelDomain);
}

function activeBookingConditions(now) {
  return [
    { status: "CONFIRMED" },
    { status: "PENDING", expiresAt: { gt: now } },
    { status: "RESERVED", expiresAt: { gt: now } },
    {
      status: { in: ["PENDING", "RESERVED"] },
      payments: { some: { status: { in: ["PAID", "PARTIALLY_PAID"] } } },
    },
  ];
}

function paymentError(message, status = 409) {
  return Object.assign(new Error(message), { paymentStatus: status });
}

async function findOrCreateDirectBooking(transaction, userId, bedSpaceId, now) {
  const [student] = await transaction.$queryRaw`
    SELECT "id", "firstName", "lastName"
    FROM "User" WHERE "id" = ${userId} FOR UPDATE
  `;
  if (!student) throw paymentError("Your student account could not be found.", 404);
  await transaction.$queryRaw`
    SELECT "id" FROM "BedSpace" WHERE "id" = ${bedSpaceId} FOR UPDATE
  `;

  const bedSpace = await transaction.bedSpace.findUnique({
    where: { id: bedSpaceId },
    select: {
      id: true,
      status: true,
      pricePaisa: true,
      room: {
        select: {
          operationalStatus: true,
          floor: {
            select: {
              block: {
                select: {
                  hostel: {
                    select: {
                      organizationId: true,
                      status: true,
                      organization: { select: { status: true } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!bedSpace) throw paymentError("This bed space could not be found.", 404);
  const hostel = bedSpace.room.floor.block.hostel;
  if (
    bedSpace.room.operationalStatus !== "ACTIVE" ||
    hostel.status !== "ACTIVE" ||
    hostel.organization.status !== "APPROVED"
  ) {
    throw paymentError("This bed space is not currently open for payment.", 409);
  }

  await transaction.booking.updateMany({
    where: {
      bedSpaceId,
      status: { in: ["PENDING", "RESERVED"] },
      expiresAt: { lte: now },
      payments: { none: { status: { in: ["PAID", "PARTIALLY_PAID"] } } },
    },
    data: { status: "EXPIRED" },
  });

  const activeForBedSpace = await transaction.booking.findFirst({
    where: { bedSpaceId, OR: activeBookingConditions(now) },
    select: { id: true, studentId: true, status: true },
  });
  if (
    activeForBedSpace?.studentId === userId &&
    ["PENDING", "RESERVED"].includes(activeForBedSpace.status) &&
    bedSpace.status === "RESERVED"
  ) {
    return activeForBedSpace.id;
  }
  if (activeForBedSpace) {
    throw paymentError("This bed space is no longer available. Choose another room.");
  }

  if (["RESERVED", "PAID"].includes(bedSpace.status)) {
    await transaction.bedSpace.update({
      where: { id: bedSpaceId },
      data: { status: "AVAILABLE" },
    });
  } else if (bedSpace.status !== "AVAILABLE") {
    throw paymentError("This bed space is no longer available. Choose another room.");
  }

  const period = await transaction.accommodationPeriod.findFirst({
    where: {
      status: "ACTIVE",
      startsAt: { lte: now },
      endsAt: { gt: now },
    },
    orderBy: { startsAt: "desc" },
    select: { id: true },
  });
  if (!period) throw paymentError("No accommodation period is currently available.", 400);
  await transaction.$queryRaw`
    SELECT "id" FROM "AccommodationPeriod" WHERE "id" = ${period.id} FOR UPDATE
  `;
  const currentPeriod = await transaction.accommodationPeriod.findFirst({
    where: {
      id: period.id,
      status: "ACTIVE",
      startsAt: { lte: now },
      endsAt: { gt: now },
    },
    select: { id: true },
  });
  if (!currentPeriod) throw paymentError("That accommodation period is unavailable.", 400);

  const existingStudentBooking = await transaction.booking.findFirst({
    where: {
      studentId: userId,
      accommodationPeriodId: currentPeriod.id,
      OR: activeBookingConditions(now),
    },
    select: { id: true },
  });
  if (existingStudentBooking) {
    throw paymentError("You already have an active booking for this period. Continue payment from that booking.");
  }

  const booking = await transaction.booking.create({
    data: {
      reference: await createBookingReference(
        transaction,
        student.firstName,
        student.lastName
      ),
      organizationId: hostel.organizationId,
      studentId: userId,
      bedSpaceId,
      accommodationPeriodId: currentPeriod.id,
      status: "PENDING",
      amountMinor: bedSpace.pricePaisa,
      currency: "GHS",
      expiresAt: new Date(now.getTime() + DIRECT_CHECKOUT_HOLD_MS),
      idempotencyKey: `pay-${randomBytes(12).toString("hex")}`,
    },
    select: { id: true },
  });
  await transaction.bedSpace.update({
    where: { id: bedSpaceId },
    data: { status: "RESERVED" },
  });
  return booking.id;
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

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Enter a valid booking reference." }, { status: 400 });
  }

  const requestedPaymentEmail =
    typeof body.customerEmail === "string" ? body.customerEmail.trim() : "";
  const paymentEmail = requestedPaymentEmail ||
    (typeof user.email === "string" ? user.email.trim() : "");
  if (!isValidPaystackEmail(paymentEmail)) {
    return NextResponse.json(
      {
        error: "Enter a valid email address for Paystack to send your payment receipt.",
        code: "PAYSTACK_EMAIL_REQUIRED",
      },
      { status: 400 }
    );
  }

  const bookingReference = body.bookingReference;
  const bedSpaceId = body.bedSpaceId;
  const isDirectPayment = body.paymentMode === "direct";
  const hasBookingReference = typeof bookingReference === "string" && bookingReference.length > 0;
  if (
    (body.paymentMode !== undefined && body.paymentMode !== "direct") ||
    (isDirectPayment && hasBookingReference) ||
    (hasBookingReference &&
      (bookingReference.length > 80 || !/^[a-zA-Z0-9-]+$/.test(bookingReference))) ||
    (!hasBookingReference &&
      (typeof bedSpaceId !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(bedSpaceId)))
  ) {
    return NextResponse.json({ error: "Enter a valid reservation or bed space." }, { status: 400 });
  }

  let payment;
  let bookingReferenceForPayment;
  let bookingStatus;
  let holdExpiresAt;
  try {
    const resolvedBedSpaceId = typeof bedSpaceId === "string"
      ? await resolveBedSpaceId(prisma, bedSpaceId)
      : bedSpaceId;
    const setup = await prisma.$transaction(
      async (transaction) => {
        let bookingId;
        let bookingBedSpaceId = resolvedBedSpaceId;
        if (isDirectPayment) {
          bookingId = await findOrCreateDirectBooking(
            transaction,
            user.id,
            resolvedBedSpaceId,
            new Date()
          );
        } else {
          const existingBooking = await transaction.booking.findFirst({
            where: hasBookingReference
              ? { reference: bookingReference, studentId: user.id }
              : {
                  studentId: user.id,
                  bedSpaceId: resolvedBedSpaceId,
                  OR: [
                    {
                      status: { in: ["PENDING", "RESERVED"] },
                      expiresAt: { gt: new Date() },
                    },
                    {
                      status: "CONFIRMED",
                      allocation: {
                        is: { status: "ACTIVE", bedSpaceId: resolvedBedSpaceId },
                      },
                    },
                  ],
                },
            select: { id: true, bedSpaceId: true },
          });
          bookingId = existingBooking?.id;
          bookingBedSpaceId = existingBooking?.bedSpaceId;
        }

        if (!bookingId) {
          throw paymentError(
            hasBookingReference
              ? "No booking with that reference was found on your account."
              : "No active reservation or payment hold was found on your account.",
            404
          );
        }

        await transaction.$queryRaw`
          SELECT "id" FROM "BedSpace" WHERE "id" = ${bookingBedSpaceId} FOR UPDATE
        `;
        await transaction.$queryRaw`
          SELECT "id" FROM "Booking" WHERE "id" = ${bookingId} FOR UPDATE
        `;
        const booking = await transaction.booking.findFirst({
          where: { id: bookingId, studentId: user.id },
          select: {
            id: true,
            reference: true,
            status: true,
            expiresAt: true,
            amountMinor: true,
            currency: true,
            allocation: {
              select: {
                bedSpaceId: true,
                status: true,
              },
            },
            student: {
              select: {
                firstName: true,
                lastName: true,
                phone: true,
              },
            },
            bedSpace: { select: { id: true, status: true } },
          },
        });
        const now = new Date();
        const hasActiveTimedReservation =
          Boolean(booking?.expiresAt) &&
          ["PENDING", "RESERVED"].includes(booking.status) &&
          booking.expiresAt > now;
        const hasActiveConfirmedAllocation =
          booking?.status === "CONFIRMED" &&
          booking.allocation?.status === "ACTIVE" &&
          booking.allocation.bedSpaceId === booking.bedSpace.id;
        if (
          !booking ||
          booking.bedSpace.id !== bookingBedSpaceId ||
          (hasBookingReference &&
            booking.status !== "RESERVED" &&
            !hasActiveConfirmedAllocation) ||
          (!hasActiveTimedReservation && !hasActiveConfirmedAllocation) ||
          booking.bedSpace.status !== "RESERVED" ||
          (typeof bedSpaceId === "string" &&
            booking.bedSpace.id !== resolvedBedSpaceId)
        ) {
          throw paymentError("This reservation or payment hold is no longer active.");
        }
        if (!Number.isSafeInteger(booking.amountMinor) || booking.amountMinor <= 0 || booking.currency !== "GHS") {
          throw paymentError("The booking amount is invalid.");
        }
        const receivedPayment = await transaction.payment.findFirst({
          where: {
            bookingId: booking.id,
            status: { in: ["PAID", "PARTIALLY_PAID"] },
          },
          select: { id: true },
        });
        if (receivedPayment) {
          throw paymentError("A payment has already been recorded for this booking.", 409);
        }

        const customerName = `${booking.student.firstName} ${booking.student.lastName}`.trim();
        const customerPhone = booking.student.phone?.trim() || null;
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
            payment: {
              accessCode: existing.providerReference,
              reference: existing.reference,
            },
            bookingReference: booking.reference,
            bookingStatus: booking.status,
            holdExpiresAt: booking.status === "PENDING" ? booking.expiresAt.toISOString() : null,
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

        return {
          payment: await transaction.payment.create({
            data: {
              bookingId: booking.id,
              reference: paymentReference(),
              customerName,
              customerPhone,
              amountMinor: booking.amountMinor,
              currency: booking.currency,
            },
          }),
          bookingReference: booking.reference,
          bookingStatus: booking.status,
          holdExpiresAt: booking.status === "PENDING" ? booking.expiresAt.toISOString() : null,
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 15000,
        timeout: 20000,
      }
    );
    payment = setup.payment;
    bookingReferenceForPayment = setup.bookingReference;
    bookingStatus = setup.bookingStatus;
    holdExpiresAt = setup.holdExpiresAt;
  } catch (error) {
    if (error?.paymentStatus) {
      return NextResponse.json({ error: error.message }, { status: error.paymentStatus });
    }
    if (error?.code === "P2034") {
      return NextResponse.json({ error: "A payment is already being prepared. Please try again." }, { status: 409 });
    }
    if (error?.code === "P2028") {
      console.error("Payment preparation transaction timed out:", error);
      return NextResponse.json(
        { error: "The database is busy preparing this payment. No Paystack checkout was started; please try again shortly." },
        { status: 503 }
      );
    }
    if (
      error?.code === "P1017" ||
      error?.code === "P1001" ||
      error?.code === "P1002" ||
      error?.code === "P2024"
    ) {
      console.error("Payment preparation failed because the database connection was interrupted:", error);
      return NextResponse.json(
        { error: "The database connection was interrupted. No payment was started; please try again shortly." },
        { status: 503 }
      );
    }
    console.error("Could not prepare payment:", error);
    const errorCode =
      typeof error?.code === "string"
        ? error.code
        : typeof error?.name === "string"
          ? error.name
          : "unknown";
    const diagnostic =
      process.env.NODE_ENV === "development" ? ` (${errorCode})` : "";
    return NextResponse.json(
      { error: `Could not prepare the payment. Please try again.${diagnostic}` },
      { status: 503 }
    );
  }

  if (payment.accessCode) {
    return NextResponse.json({
      accessCode: payment.accessCode,
      reference: payment.reference,
      holdExpiresAt,
    });
  }

  try {
    const response = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: paymentEmail,
        amount: payment.amountMinor,
        currency: payment.currency,
        reference: payment.reference,
        metadata: {
          booking_reference: bookingReferenceForPayment,
          checkout_type: bookingStatus === "PENDING" ? "direct" : "reserved",
        },
        callback_url: new URL("/api/payments/callback", request.url).toString(),
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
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
      await failPaymentAttempt(payment.id);
      console.error("Paystack initialization response was rejected:", {
        httpStatus: response.status,
        reason: rejectionReason,
        providerMessage: typeof result?.message === "string" ? result.message : null,
      });
      const error =
        response.status === 401 || response.status === 403
          ? "Paystack rejected the configured key. Check that the secret key is active for this environment."
          : response.status === 400
            ? /email/i.test(result?.message ?? "")
              ? "Paystack rejected the email address. Enter a valid email address for your payment receipt and try again."
              : "Paystack rejected the payment details. Check the reservation and account configuration."
            : "Paystack could not start the payment. Please try again.";
      return NextResponse.json(
        {
          error,
          ...(response.status === 400 && /email/i.test(result?.message ?? "")
            ? { code: "PAYSTACK_EMAIL_REJECTED" }
            : {}),
        },
        { status: 502 }
      );
    }

    await prisma.payment.update({
      where: { id: payment.id },
      data: { providerReference: accessCode },
    });
    return NextResponse.json({
      accessCode,
      reference: payment.reference,
      holdExpiresAt,
    });
  } catch (error) {
    console.error("Paystack payment initialization failed:", error);
    return NextResponse.json(
      {
        error:
          bookingStatus === "PENDING"
            ? `Could not confirm Paystack checkout initialization. Your bed remains held for up to ${DIRECT_CHECKOUT_HOLD_MINUTES} minutes; please retry.`
            : "Could not confirm Paystack checkout initialization. Your 48-hour reservation remains active; please retry.",
      },
      { status: 502 }
    );
  }
}
