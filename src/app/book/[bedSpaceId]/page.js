import { Suspense } from "react";
import BookingForm from "./booking-form";

async function BookingRoute({ params }) {
  const { bedSpaceId } = await params;
  return <BookingForm key={bedSpaceId} bedSpaceId={bedSpaceId} />;
}

export default function BookingPage({ params }) {
  return (
    <Suspense fallback={<main className="booking-page"><div className="booking-content">Loading room…</div></main>}>
      <BookingRoute params={params} />
    </Suspense>
  );
}
