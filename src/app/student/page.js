import { Suspense } from "react";
import SiteFooter from "@/components/site-footer";
import SiteHeader from "@/components/site-header";
import StudentMaintenance from "./student-maintenance";
import StudentPortalSkeletonContent from "./student-portal-skeleton";

export const metadata = { title: "Request Maintenance" };

function StudentLoading() {
  return (
    <>
      <main className="info-page" aria-busy="true">
        <SiteHeader />
        <StudentPortalSkeletonContent />
      </main>
      <SiteFooter />
    </>
  );
}

async function StudentPortalContent() {
  return (
    <>
      <main className="info-page">
        <SiteHeader />
        <section className="info-content student-portal">
          <span className="section-kicker">Request</span>
          <h1>Maintenance request</h1>
          <p className="info-intro">
            Describe a maintenance issue and send it to the hostel team.
          </p>
          <StudentMaintenance />
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

export default function StudentPage() {
  return (
    <Suspense fallback={<StudentLoading />}>
      <StudentPortalContent />
    </Suspense>
  );
}
