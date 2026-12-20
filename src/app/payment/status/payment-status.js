"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

const paymentMessages = {
  success: {
    title: "Payment confirmed",
    message: "Your payment was verified and your accommodation is confirmed.",
  },
  review: {
    title: "Payment received — review needed",
    message: "Your payment was received, but we could not automatically confirm the booking. Contact support so we can resolve it.",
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
  const router = useRouter();
  const result = searchParams.get("result");
  const reference = searchParams.get("reference") ?? "";
  const payment = paymentMessages[result] ?? paymentMessages.pending;
  const [checking, setChecking] = useState(false);
  const [checkMessage, setCheckMessage] = useState("");

  async function checkPaymentStatus() {
    if (!reference || checking) return;
    setChecking(true);
    setCheckMessage("");

    try {
      const response = await fetch("/api/payments/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference }),
      });
      const verification = await response.json().catch(() => ({}));

      if (response.status === 401) {
        const next = `/payment/status?result=pending&reference=${encodeURIComponent(reference)}`;
        router.push(`/login?next=${encodeURIComponent(next)}`);
        return;
      }
      if (verification.result === "success" || verification.result === "failed" || verification.result === "review") {
        const params = new URLSearchParams({
          result: verification.result,
          reference,
        });
        router.replace(`/payment/status?${params}`);
        return;
      }
      if (!response.ok) {
        throw new Error(verification.error || "Could not check the payment status yet.");
      }
      setCheckMessage("The payment is still processing. Please check again shortly.");
    } catch (error) {
      setCheckMessage(error.message || "Could not check the payment status yet.");
    } finally {
      setChecking(false);
    }
  }

  return (
    <main className="booking-page">
      <div className="booking-content">
        <section className="payment-card">
          <span className="section-kicker">Accommodation payment</span>
          <h1>{payment.title}</h1>
          <p>{payment.message}</p>
          {reference && <p className="payment-reference">Payment reference: <strong>{reference}</strong></p>}
          {result === "pending" && reference && (
            <button className="btn btn-ghost" type="button" onClick={checkPaymentStatus} disabled={checking}>
              {checking ? "Checking payment…" : "Check payment status"}
            </button>
          )}
          {checkMessage && <p role="status">{checkMessage}</p>}
          {["review", "pending"].includes(result) ? (
            <p><a href="mailto:support@hostelsync.app">Contact support</a></p>
          ) : null}
          <Link href="/rooms" className="btn btn-primary">Back to rooms</Link>
        </section>
      </div>
    </main>
  );
}
