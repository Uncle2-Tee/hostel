import { Suspense } from "react";
import PaymentStatus from "./payment-status";

export default function Page() {
  return (
    <Suspense fallback={<main className="booking-page"><div className="booking-content">Checking payment status…</div></main>}>
      <PaymentStatus />
    </Suspense>
  );
}
