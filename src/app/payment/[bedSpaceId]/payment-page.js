"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { BookingPageSkeleton } from "@/components/page-skeletons";
import { DIRECT_CHECKOUT_HOLD_MINUTES } from "@/lib/payment-constants";
import {
  findRoomBedSpace,
  fetchRoomAvailability,
  getConfiguredBedSpaceListing,
  getCachedRoomAvailability,
  shouldRefreshRoomAvailability,
} from "@/lib/room-availability";

const fallbackRoomImage =
  "https://images.unsplash.com/photo-1598928506311-c55ded91a20c?auto=format&fit=crop&w=1200&q=85";

function paymentStatusUrl(result, reference) {
  const params = new URLSearchParams({ result, reference });
  return `/payment/status?${params}`;
}

function isValidPaymentEmail(value) {
  const email = value.trim();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return false;
  const topLevelDomain = email.split("@")[1].split(".").pop().toLowerCase();
  return !["local", "localhost", "test", "invalid", "example"].includes(topLevelDomain);
}

export default function PaymentPage({ bedSpaceId, bookingReference = "" }) {
  const router = useRouter();
  const [listing, setListing] = useState(() => getConfiguredBedSpaceListing(bedSpaceId));
  const [loading, setLoading] = useState(true);
  const [availabilityConfirmed, setAvailabilityConfirmed] = useState(false);
  const [availabilityWarning, setAvailabilityWarning] = useState("");
  const [loadError, setLoadError] = useState("");
  const [roomNotFound, setRoomNotFound] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [paymentEmail, setPaymentEmail] = useState("");
  const activeBookingReference = bookingReference;
  const [activePaymentReference, setActivePaymentReference] = useState("");
  const room = listing?.room;
  const bedSpace = listing?.bedSpace;
  const hasMyPaymentHold = room?.myPendingPaymentBedSpaceId === bedSpace?.id;
  const hasMyReservation =
    (Boolean(activeBookingReference) && bedSpace?.status === "reserved") ||
    room?.myReservedBedSpaceId === bedSpace?.id;
  const hasActiveBooking = hasMyReservation || hasMyPaymentHold;
  const directPayment =
    bedSpace?.status === "available" && !hasActiveBooking && !activeBookingReference;
  const isDirectCheckout = directPayment || hasMyPaymentHold;

  useEffect(() => {
    let active = true;

    function applyAvailability(availability) {
      const match = findRoomBedSpace(availability.rooms, bedSpaceId);
      const room = match?.room;
      const bedSpace = match?.bedSpace;
      setListing(room && bedSpace ? { room, bedSpace } : null);
      setRoomNotFound(!room || !bedSpace);
      setAvailabilityConfirmed(Boolean(room && bedSpace && !availability.isStale));
      setAvailabilityWarning(
        availability.isStale
          ? "Live availability could not be refreshed. It will be checked again before payment."
          : ""
      );
      if (!room || !bedSpace) {
        setLoadError("This bed space could not be found.");
      } else if (
        bedSpace.status !== "available" &&
        bedSpace.status !== "reserved"
      ) {
        setLoadError("This bed space is no longer available.");
      } else {
        setLoadError("");
      }
    }

    const cachedAvailability = getCachedRoomAvailability();
    const hasUsableCachedAvailability =
      cachedAvailability &&
      (bookingReference || !shouldRefreshRoomAvailability(cachedAvailability));
    if (hasUsableCachedAvailability) {
      Promise.resolve().then(() => {
        if (!active) return;
        applyAvailability({
          ...cachedAvailability,
          isStale: shouldRefreshRoomAvailability(cachedAvailability),
        });
        setLoading(false);
      });
    }

    async function loadRoom() {
      try {
        const availability = await fetchRoomAvailability();
        if (active) applyAvailability(availability);
      } catch (error) {
        if (active) {
          setAvailabilityConfirmed(false);
          if (getConfiguredBedSpaceListing(bedSpaceId)) {
            setAvailabilityWarning(
              "Live availability could not be checked. It will be confirmed before payment."
            );
          } else {
            setLoadError(error.message);
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    if (shouldRefreshRoomAvailability(cachedAvailability) || !bookingReference) loadRoom();
    return () => {
      active = false;
    };
  }, [bedSpaceId, bookingReference, loadAttempt]);

  function retryRoomLoad() {
    setLoading(true);
    setLoadError("");
    setAvailabilityWarning("");
    setAvailabilityConfirmed(false);
    setRoomNotFound(false);
    setListing(getConfiguredBedSpaceListing(bedSpaceId));
    setLoadAttempt((attempt) => attempt + 1);
  }

  async function submitPayment(event) {
    event.preventDefault();
    if (!listing || submitting) return;
    if (!isValidPaymentEmail(paymentEmail)) {
      setMessage("Enter a valid email address for your payment receipt.");
      return;
    }

    setSubmitting(true);
    setMessage("");
    try {
      const paymentResponse = await fetch("/api/payments/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerEmail: paymentEmail.trim(),
          ...(activeBookingReference && !directPayment
            ? { bookingReference: activeBookingReference }
            : {
                bedSpaceId: bedSpace.id,
                ...(directPayment ? { paymentMode: "direct" } : {}),
              }),
        }),
      });
      const paymentResult = await paymentResponse.json();
      if (paymentResponse.status === 401) {
        router.push(`/login?next=${encodeURIComponent(
          activeBookingReference
            ? `/payment/${bedSpaceId}?bookingReference=${encodeURIComponent(activeBookingReference)}`
            : `/payment/${bedSpaceId}`
        )}`);
        return;
      }
      if (!paymentResponse.ok) {
        throw new Error(paymentResult.error || "Could not start the payment.");
      }

      if (typeof paymentResult.accessCode !== "string" || !paymentResult.accessCode) {
        throw new Error("Paystack did not return a valid checkout session.");
      }

      const { default: PaystackPop } = await import("@paystack/inline-js");
      const paystack = new PaystackPop();
      paystack.resumeTransaction(paymentResult.accessCode, {
        onSuccess: async (transaction) => {
          setActivePaymentReference(transaction.reference);
          try {
            const verificationResponse = await fetch("/api/payments/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ reference: transaction.reference }),
            });
            const verificationResult = await verificationResponse.json().catch(() => ({}));
            if (verificationResult.result === "success") {
              router.push(paymentStatusUrl("success", transaction.reference));
            } else if (verificationResult.result === "failed") {
              router.push(paymentStatusUrl("failed", transaction.reference));
            } else if (verificationResult.result === "review") {
              router.push(paymentStatusUrl("review", transaction.reference));
            } else if (!verificationResponse.ok) {
              throw new Error(verificationResult.error || "Could not verify your payment.");
            } else {
              router.push(paymentStatusUrl("pending", transaction.reference));
            }
          } catch (error) {
            setMessage(error.message);
            setSubmitting(false);
          }
        },
        onCancel: async () => {
          try {
            const cancellationResponse = await fetch("/api/payments/cancel", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ reference: paymentResult.reference }),
            });
            const cancellationResult = await cancellationResponse.json().catch(() => ({}));
            if (cancellationResult.result === "success") {
              router.push(paymentStatusUrl("success", paymentResult.reference));
              return;
            }
            if (cancellationResponse.status === 202) {
              setMessage(cancellationResult.error || "Payment is still processing.");
              return;
            }
            if (!cancellationResponse.ok) {
              throw new Error(cancellationResult.error || "Could not cancel checkout.");
            }
            setMessage(
              isDirectCheckout
                ? "Checkout cancelled. The temporary payment hold has been released."
                : "Payment was cancelled. Your 48-hour reservation is still active."
            );
            setLoadAttempt((attempt) => attempt + 1);
          } catch (error) {
            setMessage(error.message);
          } finally {
            setSubmitting(false);
          }
        },
        onError: (error) => {
          setMessage(error.message || "Could not load Paystack checkout.");
          setSubmitting(false);
        },
      });
    } catch (error) {
      setMessage(error.message);
      setSubmitting(false);
    }
  }

  const reservationNotOwned = bedSpace?.status === "reserved" && !hasActiveBooking;
  const image =
    typeof room?.image === "string" && room.image.trim() ? room.image : fallbackRoomImage;
  const paymentEmailField = (
    <label>
      Email address for Paystack receipt
      <input
        name="customerEmail"
        type="email"
        autoComplete="email"
        maxLength={254}
        required
        value={paymentEmail}
        onChange={(event) => setPaymentEmail(event.target.value)}
        placeholder="name@example.com"
      />
    </label>
  );

  if (loading && !listing) {
    return <BookingPageSkeleton loadingLabel="Loading payment details" />;
  }

  if (!listing || loadError) {
    return (
      <main className="booking-page">
        <div className="booking-content">
          <Link href="/rooms" className="rooms-home-link"><ArrowLeft size={15} /> Back to rooms</Link>
          <section className="payment-card">
            <h1>{roomNotFound ? "Room not found" : listing ? "Bed space unavailable" : "Availability temporarily unavailable"}</h1>
            <p role="alert">{loadError || "Could not load live room availability. Please try again."}</p>
            {!roomNotFound && (
              <button
                className="btn btn-primary"
                type="button"
                onClick={retryRoomLoad}
              >
                Try again
              </button>
            )}
            <Link href="/rooms" className="btn btn-ghost">Return to rooms</Link>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="booking-page">
      <div className="booking-content">
        <Link href="/rooms" className="rooms-home-link"><ArrowLeft size={15} /> Back to rooms</Link>
        <div className="booking-layout">
          <article className="booking-room-card">
            <div className="booking-room-image">
              <Image src={image} alt={`Room ${room.roomNumber} at ${room.hostelName}`} fill sizes="(max-width: 700px) 100vw, 300px" loading="eager" />
            </div>
            <div className="booking-room-info">
              <span className={`room-status ${availabilityConfirmed ? bedSpace.status : "unavailable"}`}>
                {!availabilityConfirmed
                  ? loading ? "Confirming availability" : "Availability unverified"
                  : hasMyPaymentHold
                  ? "Payment hold active"
                  : hasMyReservation
                    ? "Reserved for you"
                  : bedSpace.status === "reserved" ? "Reserved" : "Available"}
              </span>
              <h1>Room {room.roomNumber} · Bed {bedSpace.code}</h1>
              <p>{room.hostelName} · {room.hostelLocation}</p>
              <strong>GHS {bedSpace.price.toLocaleString()}</strong>
            </div>
          </article>

          <section className="booking-card">
            {availabilityWarning && (
              <p className="booking-period-message" role="status">{availabilityWarning}</p>
            )}
            {directPayment ? (
              <>
                <span className="section-kicker">Secure checkout</span>
                <h2>Pay now</h2>
                <p className="booking-hold-notice">
                  We hold this bed for {DIRECT_CHECKOUT_HOLD_MINUTES} minutes while you complete Paystack; if checkout is cancelled or expires, it returns to availability.
                </p>
                {message && <p className="booking-message" role="alert">{message}</p>}
                {paymentEmailField}
                <button className="btn btn-primary" type="button" onClick={submitPayment} disabled={submitting} aria-busy={submitting}>
                  {submitting ? "Opening Paystack checkout…" : `Pay now · GHS ${bedSpace.price.toLocaleString()}`}
                </button>
                <p className="booking-note">Prefer to pay later? Reserve this bed for 48 hours instead.</p>
                <Link href={`/book/${bedSpace.id}`} className="btn btn-ghost">Reserve for 48 hours</Link>
              </>
            ) : reservationNotOwned ? (
              <>
                <span className="section-kicker">Reservation required</span>
                <h2>Find your reservation</h2>
                <p>This bed space is not linked to an active reservation on your account. Sign in with the account used to reserve it, or return to the rooms list.</p>
                <Link
                  href={`/login?next=${encodeURIComponent(`/payment/${bedSpaceId}`)}`}
                  className="btn btn-primary"
                >
                  Sign in to continue
                </Link>
              </>
            ) : (
              <form onSubmit={submitPayment}>
                <span className="section-kicker">Secure checkout</span>
                <h2>Pay for your space</h2>
                <p className="booking-hold-notice">
                  {activeBookingReference
                    ? "Your reservation is already active. Continue to Paystack to make the payment."
                    : hasMyPaymentHold
                      ? `Your bed is held for this payment. Complete checkout within ${DIRECT_CHECKOUT_HOLD_MINUTES} minutes to keep it.`
                      : "We found your active reservation. Continue to Paystack to make the payment."}
                </p>
                {message && <p className="booking-message" role="alert">{message}</p>}
                {paymentEmailField}
                <button className="btn btn-primary" type="submit" disabled={submitting} aria-busy={submitting}>
                  {submitting
                    ? activePaymentReference ? "Verifying payment…" : "Opening Paystack checkout…"
                    : `Pay securely · GHS ${bedSpace.price.toLocaleString()}`}
                </button>
                <p className="booking-note"><ShieldCheck size={14} /> Payment is securely processed by Paystack. Your reservation remains active if you cancel checkout.</p>
              </form>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
