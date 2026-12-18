import { Suspense } from "react";
import { PaymentStatusSkeleton } from "@/components/page-skeletons";
import PaymentStatus from "./payment-status";

export default function Page() {
  return (
    <Suspense fallback={<PaymentStatusSkeleton />}>
      <PaymentStatus />
    </Suspense>
  );
}
