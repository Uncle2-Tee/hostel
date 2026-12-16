"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

const paymentMessages = {
  success: {
    title: "Payment confirmed",
    message: "Your payment was verified and your accommodation is confirmed.",
  },
  review: {
    title: "Payment received — review needed",
    message: "Your payment was received, but we could not automatically confirm the reservation. Contact support so we can resolve it.",
  },
  pending: {
    title: "Payment verification pending",
    message: "We could not confirm the payment yet. Please wait a moment and contact support if your account was charged.",
  },
  failed: {
    title: "Payment not completed",
    message: "Paystack did not confirm a successful payment. You can return to the rooms list and try again.",
  },
};

export default function PaymentStatus() {
  const searchParams = useSearchParams();
  const payment = paymentMessages[searchParams.get("result")] ?? paymentMessages.pending;

  return (
    <main className="booking-page">
      <div className="booking-content">
        <section className="payment-card">
          <span className="section-kicker">Accommodation payment</span>
          <h1>{payment.title}</h1>
          <p>{payment.message}</p>
          {["review", "pending"].includes(searchParams.get("result")) ? (
            <p><a href="mailto:support@hostelsync.app">Contact support</a></p>
          ) : null}
          <Link href="/rooms" className="btn btn-primary">Back to rooms</Link>
        </section>
      </div>
    </main>
  );
}
