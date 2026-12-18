import { Suspense } from "react";
import { BookingPageSkeleton } from "@/components/page-skeletons";
import PaymentPage from "./payment-page";

async function PaymentRoute({ params, searchParams }) {
  const [{ bedSpaceId }, query] = await Promise.all([params, searchParams]);
  return (
    <PaymentPage
      key={`${bedSpaceId}:${typeof query.bookingReference === "string" ? query.bookingReference : ""}`}
      bedSpaceId={bedSpaceId}
      bookingReference={typeof query.bookingReference === "string" ? query.bookingReference : ""}
    />
  );
}

export default function Page({ params, searchParams }) {
  return (
    <Suspense fallback={<BookingPageSkeleton loadingLabel="Loading payment details" />}>
      <PaymentRoute params={params} searchParams={searchParams} />
    </Suspense>
  );
}
