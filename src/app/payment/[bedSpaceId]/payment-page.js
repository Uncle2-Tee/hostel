"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { BookingPageSkeleton } from "@/components/page-skeletons";
import {
  fetchRoomAvailability,
  getCachedRoomAvailability,
  shouldRefreshRoomAvailability,
} from "@/lib/room-availability";

const fallbackRoomImage =
  "https://images.unsplash.com/photo-1598928506311-c55ded91a20c?auto=format&fit=crop&w=1200&q=85";

export default function PaymentPage({ bedSpaceId, bookingReference = "" }) {
  const router = useRouter();
  const [listing, setListing] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [roomNotFound, setRoomNotFound] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [activeBookingReference, setActiveBookingReference] = useState(bookingReference);
  const [activePaymentReference, setActivePaymentReference] = useState("");
  const idempotencyKey = useRef(null);

  useEffect(() => {
    let active = true;

    function applyAvailability(availability) {
      const rooms = availability.rooms;
      const room = rooms.find((item) =>
        item.bedSpaces?.some((bedSpace) => bedSpace.id === bedSpaceId)
      );
      const bedSpace = room?.bedSpaces.find((item) => item.id === bedSpaceId);
      setListing(room && bedSpace ? { room, bedSpace } : null);
      setRoomNotFound(!room || !bedSpace);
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
    if (cachedAvailability) {
      Promise.resolve().then(() => {
        if (!active) return;
        applyAvailability(cachedAvailability);
        setLoading(false);
      });
    }

    async function loadRoom() {
      try {
        const availability = await fetchRoomAvailability();
        if (active) applyAvailability(availability);
      } catch (error) {
        if (active) setLoadError(error.message);
      } finally {
        if (active) setLoading(false);
      }
    }

    if (shouldRefreshRoomAvailability(cachedAvailability)) loadRoom();
    return () => {
      active = false;
    };
  }, [bedSpaceId, activeBookingReference, loadAttempt]);

  function retryRoomLoad() {
    setLoading(true);
    setLoadError("");
    setRoomNotFound(false);
    setListing(null);
    setLoadAttempt((attempt) => attempt + 1);
  }

  async function submitPayment(event) {
    event.preventDefault();
    if (!listing || submitting) return;

    setSubmitting(true);
    setMessage("");
    let reference = activeBookingReference;
    try {
      const form = new FormData(event.currentTarget);
      const needsReservation = !reference && bedSpace.status !== "reserved";
      if (needsReservation) {
        const key = idempotencyKey.current ?? crypto.randomUUID();
        idempotencyKey.current = key;
        const reservationResponse = await fetch("/api/bookings", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": key,
          },
          body: JSON.stringify({
            bedSpaceId,
            name: form.get("name"),
            phone: form.get("phone"),
          }),
        });
        const reservationResult = await reservationResponse.json();
        if (reservationResponse.status === 401) {
          router.push(`/login?next=${encodeURIComponent(`/payment/${bedSpaceId}`)}`);
          return;
        }
        if (!reservationResponse.ok) {
          throw new Error(reservationResult.error || "Could not reserve this bed space.");
        }
        reference = reservationResult.booking.reference;
        setActiveBookingReference(reference);
      }

      const paymentResponse = await fetch("/api/payments/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(reference ? { bookingReference: reference } : { bedSpaceId }),
          name: form.get("name"),
          phone: form.get("phone"),
        }),
      });
      const paymentResult = await paymentResponse.json();
      if (paymentResponse.status === 401) {
        router.push(`/login?next=${encodeURIComponent(
          reference
            ? `/payment/${bedSpaceId}?bookingReference=${encodeURIComponent(reference)}`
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
            const verificationResult = await verificationResponse.json();
            if (verificationResult.result === "success") {
              router.push("/payment/status?result=success");
            } else if (verificationResult.result === "failed") {
              router.push("/payment/status?result=failed");
            } else if (!verificationResponse.ok) {
              throw new Error(verificationResult.error || "Could not verify your payment.");
            } else {
              router.push("/payment/status?result=pending");
            }
          } catch (error) {
            setMessage(error.message);
            setSubmitting(false);
          }
        },
        onCancel: () => {
          setMessage("Payment was cancelled. Your reservation is still active.");
          setSubmitting(false);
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

  const room = listing?.room;
  const bedSpace = listing?.bedSpace;
  const recoveringReservation = bedSpace?.status === "reserved" && !activeBookingReference;
  const image =
    typeof room?.image === "string" && room.image.trim() ? room.image : fallbackRoomImage;

  if (loading) {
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
              <Image src={image} alt={`Room ${room.roomNumber} at ${room.hostelName}`} fill sizes="(max-width: 700px) 100vw, 300px" />
            </div>
            <div className="booking-room-info">
              <span className={`room-status ${activeBookingReference || recoveringReservation ? "reserved" : "available"}`}>
                {activeBookingReference ? "Reserved for you" : recoveringReservation ? "Reserved" : "Available"}
              </span>
              <h1>Room {room.roomNumber} · Bed {bedSpace.code}</h1>
              <p>{room.hostelName} · {room.hostelLocation}</p>
              <strong>GHS {bedSpace.price.toLocaleString()} <span>/ semester</span></strong>
            </div>
          </article>

          <section className="booking-card">
            <form onSubmit={submitPayment}>
              <span className="section-kicker">Secure checkout</span>
              <h2>Pay for your space</h2>
              {recoveringReservation ? (
                <p className="booking-hold-notice">
                  This bed space is reserved. Check whether you have an active reservation to continue payment.
                </p>
              ) : (
                <p className="booking-hold-notice">
                  {activeBookingReference
                    ? "Continue to Paystack to securely pay for your existing reservation."
                    : "Your bed space will be reserved for 48 hours while you complete checkout with Paystack."}
                </p>
              )}
              {!recoveringReservation && (
                <>
                  <label htmlFor="payment-name">Full name</label>
                  <input
                    id="payment-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    minLength={2}
                    maxLength={161}
                    required
                    placeholder="Enter your full name"
                  />
                  <label htmlFor="payment-phone">Phone number</label>
                  <input
                    id="payment-phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    maxLength={40}
                    required
                    placeholder="e.g. 024 123 4567"
                  />
                </>
              )}
              {message && <p className="booking-message" role="alert">{message}</p>}
              <button className="btn btn-primary" type="submit" disabled={submitting}>
                {submitting
                  ? activePaymentReference ? "Verifying payment…" : recoveringReservation ? "Checking reservation…" : "Opening secure checkout…"
                  : recoveringReservation
                    ? "Check reservation & continue"
                    : `Pay securely · GHS ${bedSpace.price.toLocaleString()}`}
              </button>
              <p className="booking-note"><ShieldCheck size={14} /> Payment is securely processed by Paystack. Your card details are never stored here.</p>
            </form>
          </section>
        </div>
      </div>
    </main>
  );
}
