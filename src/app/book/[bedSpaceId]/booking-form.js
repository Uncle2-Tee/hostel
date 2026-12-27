"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { BookingPageSkeleton } from "@/components/page-skeletons";
import {
  findRoomBedSpace,
  fetchRoomAvailability,
  getConfiguredBedSpaceListing,
  getCachedRoomAvailability,
  shouldRefreshRoomAvailability,
} from "@/lib/room-availability";

const fallbackRoomImage =
  "https://images.unsplash.com/photo-1598928506311-c55ded91a20c?auto=format&fit=crop&w=1200&q=85";

function formatPeriodDate(value) {
  return new Intl.DateTimeFormat("en-GH", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(value));
}

export default function BookingForm({ bedSpaceId }) {
  const router = useRouter();
  const [listing, setListing] = useState(() => getConfiguredBedSpaceListing(bedSpaceId));
  const [loading, setLoading] = useState(true);
  const [availabilityConfirmed, setAvailabilityConfirmed] = useState(false);
  const [availabilityWarning, setAvailabilityWarning] = useState("");
  const [loadError, setLoadError] = useState("");
  const [roomNotFound, setRoomNotFound] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [booking, setBooking] = useState(null);
  const [currentPeriod, setCurrentPeriod] = useState(null);
  const [periodLoading, setPeriodLoading] = useState(true);
  const [periodLoadError, setPeriodLoadError] = useState("");
  const idempotencyKey = useRef(null);

  useEffect(() => {
    let active = true;

    async function loadCurrentPeriod() {
      try {
        const response = await fetch("/api/accommodation-periods", { cache: "no-store" });
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || "Could not load the current academic session.");
        }
        if (!Array.isArray(result.periods)) {
          throw new Error("The academic session response was invalid.");
        }
        if (active) setCurrentPeriod(result.periods[0] ?? null);
      } catch (error) {
        if (active) {
          setPeriodLoadError(error.message || "Could not load the current academic session.");
          console.error("Could not load the student booking session:", error);
        }
      } finally {
        if (active) setPeriodLoading(false);
      }
    }

    loadCurrentPeriod();
    return () => {
      active = false;
    };
  }, []);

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
          ? "Live availability could not be refreshed. It will be checked again when you reserve."
          : ""
      );
      if (!room || !bedSpace) {
        setLoadError("This room link may be out of date. Return to the rooms page and choose a current listing.");
      } else if (bedSpace.status !== "available") {
        setLoadError("This bed space is no longer available.");
      } else {
        setLoadError("");
      }
    }

    const cachedAvailability = getCachedRoomAvailability();
    if (cachedAvailability) {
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
              "Live availability could not be checked. It will be confirmed when you reserve."
            );
          } else {
            setLoadError(error.message);
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    if (shouldRefreshRoomAvailability(cachedAvailability)) loadRoom();
    return () => {
      active = false;
    };
  }, [bedSpaceId, loadAttempt]);

  function retryRoomLoad() {
    setLoading(true);
    setLoadError("");
    setAvailabilityWarning("");
    setAvailabilityConfirmed(false);
    setRoomNotFound(false);
    setListing(getConfiguredBedSpaceListing(bedSpaceId));
    setLoadAttempt((attempt) => attempt + 1);
  }

  async function submitReservation(event) {
    event.preventDefault();
    if (!listing || submitting) return;

    setSubmitting(true);
    setMessage("");
    try {
      const form = new FormData(event.currentTarget);
      const key = idempotencyKey.current ?? crypto.randomUUID();
      idempotencyKey.current = key;
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        body: JSON.stringify({
          bedSpaceId: listing.bedSpace.id,
          name: form.get("name"),
          phone: form.get("phone"),
        }),
      });
      const result = await response.json();
      if (response.status === 401) {
        router.push(`/login?next=${encodeURIComponent(`/book/${bedSpaceId}`)}`);
        return;
      }
      if (!response.ok) throw new Error(result.error || "Could not reserve this room.");
      setBooking(result.booking);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading && !listing) {
    return <BookingPageSkeleton actionLabel="Confirm reservation" />;
  }

  if (!listing || loadError) {
    return (
      <main className="booking-page">
        <div className="booking-content">
          <Link href="/rooms" className="rooms-home-link"><ArrowLeft size={15} /> Back to rooms</Link>
          <section className="booking-card">
            <h1>{roomNotFound ? "Room unavailable" : listing ? "Bed space unavailable" : "Availability temporarily unavailable"}</h1>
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
          </section>
        </div>
      </main>
    );
  }

  const { room, bedSpace } = listing;
  const image = typeof room.image === "string" && room.image.trim() ? room.image : fallbackRoomImage;

  return (
    <main className="booking-page">
      <div className="booking-content">
        <Link href="/rooms" className="rooms-home-link"><ArrowLeft size={15} /> Back to rooms</Link>
        <div className="booking-layout">
          <article className="booking-room-card">
            <div className="booking-room-image">
              <Image src={image} alt={`Room ${room.roomNumber} at ${room.hostelName}`} fill sizes="(max-width: 760px) 100vw, 50vw" />
            </div>
            <div className="booking-room-info">
              <span className={`room-status ${availabilityConfirmed ? "available" : "unavailable"}`}>
                {availabilityConfirmed
                  ? "Available"
                  : loading
                    ? "Confirming availability"
                    : "Availability unverified"}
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
            {!periodLoading && periodLoadError ? (
              <p className="booking-period-message booking-period-error" role="alert">{periodLoadError}</p>
            ) : !periodLoading && currentPeriod ? (
              <aside className="booking-period" aria-label="Current academic session">
                <span>Current academic session</span>
                <strong>{currentPeriod.name}</strong>
                <p>
                  {formatPeriodDate(currentPeriod.startsAt)} – {formatPeriodDate(currentPeriod.endsAt)}
                </p>
              </aside>
            ) : !periodLoading ? (
              <p className="booking-period-message" role="status">
                No active academic session is currently available for reservations.
              </p>
            ) : null}
            {booking ? (
              <>
                <span className="section-kicker">Reservation created</span>
                <h2>Your room is reserved</h2>
                <p>Reservation reference: <strong>{booking.reference}</strong></p>
                <p>Reserved until {new Date(booking.expiresAt).toLocaleString()}.</p>
                <p>You can pay securely now or before the reservation expires.</p>
                <Link
                  href={`/payment/${bedSpace.id}?bookingReference=${encodeURIComponent(booking.reference)}`}
                  className="btn btn-primary"
                >
                  Pay now with Paystack
                </Link>
              </>
            ) : (
              <form onSubmit={submitReservation}>
                <span className="section-kicker">Reserve your space</span>
                <h2>Confirm reservation</h2>
                <p className="booking-hold-notice">Your room will be held for 48 hours. You can pay securely with Paystack now or later.</p>
              <label htmlFor="name">Full name</label>
              <input
                id="name"
                name="name"
                type="text"
                autoComplete="name"
                minLength={2}
                maxLength={161}
                required
                placeholder="Enter your full name"
              />
                <label htmlFor="phone">Phone number</label>
                <input
                  id="phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  maxLength={40}
                  required
                  placeholder="e.g. 024 123 4567"
                />
                {message && <p className="booking-message" role="alert">{message}</p>}
                <button
                  className="btn btn-primary"
                  type="submit"
                >
                  Confirm reservation
                </button>
              <p className="booking-note">You’ll need to sign in and provide your name and phone number to reserve.</p>
              </form>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
