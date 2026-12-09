"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { hostels, rooms } from "@/data/hostels";

export default function BookingForm({ bedSpaceId }) {
  const router = useRouter();
  const room = rooms.find((item) => item.id === bedSpaceId);
  const hostel = hostels.find((item) => item.id === room?.hostelId);
  const [periods, setPeriods] = useState([]);
  const [periodId, setPeriodId] = useState("");
  const [loadingPeriods, setLoadingPeriods] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [booking, setBooking] = useState(null);
  const idempotencyKey = useRef(null);

  useEffect(() => {
    let active = true;
    fetch("/api/accommodation-periods")
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not load booking periods.");
        if (active) {
          setPeriods(result.periods);
          setPeriodId(result.periods[0]?.id ?? "");
        }
      })
      .catch((error) => {
        if (active) setMessage(error.message);
      })
      .finally(() => {
        if (active) setLoadingPeriods(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function submitReservation(event) {
    event.preventDefault();
    if (!room || !periodId || submitting) return;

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
          bedSpaceId: room.id,
          accommodationPeriodId: periodId,
          phone: form.get("phone"),
          studentNumber: form.get("studentNumber"),
        }),
      });
      const result = await response.json();
      if (response.status === 401) {
        router.push(`/login?next=${encodeURIComponent(`/book/${room.id}`)}`);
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

  if (!room || !hostel) {
    return (
      <main className="booking-page">
        <Link href="/rooms" className="rooms-home-link"><ArrowLeft size={15} /> Back to rooms</Link>
        <div className="booking-card"><h1>Room not found</h1><p>This room is not in the current room list.</p></div>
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
              <Image src={room.image} alt={`Room ${room.roomNumber} at ${hostel.name}`} fill sizes="(max-width: 760px) 100vw, 50vw" />
            </div>
            <div className="booking-room-info">
              <span className="room-status available">Available</span>
              <h1>Room {room.roomNumber} · Bed {room.bed}</h1>
              <p>{hostel.name} · {hostel.location}</p>
              <strong>GHS {room.price.toLocaleString()} <span>/ semester</span></strong>
            </div>
          </article>

          <section className="booking-card">
            {booking ? (
              <>
                <span className="section-kicker">Reservation created</span>
                <h2>Your room is reserved</h2>
                <p>Reservation reference: <strong>{booking.reference}</strong></p>
                <p>Reserved until {new Date(booking.expiresAt).toLocaleString()}.</p>
                <p>You can pay later before the reservation expires. Unpaid reservations are released after 48 hours.</p>
                <Link href="/rooms" className="btn btn-primary">Back to rooms</Link>
              </>
            ) : (
              <form onSubmit={submitReservation}>
                <span className="section-kicker">Reserve your space</span>
                <h2>Confirm reservation</h2>
                <p>Your room will be held for 48 hours. You can arrange payment later.</p>
                <label htmlFor="accommodation-period">Accommodation period</label>
                <select
                  id="accommodation-period"
                  value={periodId}
                  onChange={(event) => setPeriodId(event.target.value)}
                  disabled={loadingPeriods || periods.length === 0}
                  required
                >
                  <option value="">
                    {loadingPeriods ? "Loading periods…" : "No booking periods available"}
                  </option>
                  {periods.map((period) => (
                    <option key={period.id} value={period.id}>{period.name}</option>
                  ))}
                </select>
                <label htmlFor="phone">Phone number</label>
                <input
                  id="phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  maxLength={40}
                  required
                  placeholder="e.g. +233 24 123 4567"
                />
                <label htmlFor="student-number">Student index number</label>
                <input
                  id="student-number"
                  name="studentNumber"
                  maxLength={80}
                  required
                  placeholder="e.g. UCC2024/00123"
                />
                {message && <p className="booking-message" role="alert">{message}</p>}
                <button className="btn btn-primary" type="submit" disabled={!periodId || submitting || loadingPeriods}>
                  {submitting ? "Reserving…" : "Confirm reservation"}
                </button>
                <p className="booking-note">You’ll need to sign in and provide your phone number and student index number to reserve.</p>
              </form>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
