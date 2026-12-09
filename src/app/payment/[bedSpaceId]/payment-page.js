"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { hostels, rooms } from "@/data/hostels";

export default function PaymentPage({ bedSpaceId }) {
  const room = rooms.find((item) => item.id === bedSpaceId);
  const hostel = hostels.find((item) => item.id === room?.hostelId);

  if (!room || !hostel) {
    return (
      <main className="booking-page">
        <div className="booking-content">
          <Link href="/rooms" className="rooms-home-link"><ArrowLeft size={15} /> Back to rooms</Link>
          <section className="payment-card"><h1>Room not found</h1><p>This room is not in the current room list.</p></section>
        </div>
      </main>
    );
  }

  return (
    <main className="booking-page">
      <div className="booking-content">
        <Link href="/rooms" className="rooms-home-link"><ArrowLeft size={15} /> Back to rooms</Link>
        <section className="payment-card">
          <div className="payment-room">
            <div className="payment-room-image">
              <Image src={room.image} alt={`Room ${room.roomNumber} at ${hostel.name}`} fill sizes="(max-width: 700px) 100vw, 300px" />
            </div>
            <div>
              <span className="section-kicker">Accommodation payment</span>
              <h1>Room {room.roomNumber} · Bed {room.bed}</h1>
              <p>{hostel.name} · {hostel.location}</p>
            </div>
          </div>
          <div className="payment-total">
            <span>Accommodation fee · per semester</span>
            <strong>GHS {room.price.toLocaleString()}</strong>
          </div>
          <div className="payment-notice" role="status">
            <ShieldCheck size={19} />
            <div>
              <strong>Online payment is not enabled yet</strong>
              <p>No payment has been taken. Payment processing will be available after the database and Paystack are configured.</p>
            </div>
          </div>
          <div className="payment-actions">
            <Link href={`/book/${room.id}`} className="btn btn-primary">Reserve this room</Link>
            <Link href="/rooms" className="btn btn-ghost">Return to rooms</Link>
          </div>
        </section>
      </div>
    </main>
  );
}
