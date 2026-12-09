import { Suspense } from "react";
import PaymentPage from "./payment-page";

async function PaymentRoute({ params }) {
  const { bedSpaceId } = await params;
  return <PaymentPage bedSpaceId={bedSpaceId} />;
}

export default function Page({ params }) {
  return (
    <Suspense fallback={<main className="booking-page"><div className="booking-content">Loading payment details…</div></main>}>
      <PaymentRoute params={params} />
    </Suspense>
  );
}
