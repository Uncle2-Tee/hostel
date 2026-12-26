import { Suspense } from "react";
import { BookingPageSkeleton } from "@/components/page-skeletons";
import BookingForm from "./booking-form";

async function BookingRoute({ params }) {
  const { bedSpaceId } = await params;
  return <BookingForm key={bedSpaceId} bedSpaceId={bedSpaceId} />;
}

export default function BookingPage({ params }) {
  return (
    <Suspense fallback={<BookingPageSkeleton actionLabel="Confirm reservation" />}>
      <BookingRoute params={params} />
    </Suspense>
  );
}
