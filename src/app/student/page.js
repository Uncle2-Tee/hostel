import { Suspense } from "react";
import { connection } from "next/server";
import SiteFooter from "@/components/site-footer";
import SiteHeader from "@/components/site-header";
import { prisma } from "@/lib/prisma";
import { compareRoomNumbers } from "@/lib/room-order";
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
  await connection();

  let rooms = [];
  let roomLoadError = "";
  if (!process.env.DATABASE_URL) {
    roomLoadError = "Room names are temporarily unavailable. Please try again later.";
  } else {
    try {
      rooms = await prisma.room.findMany({
        where: {
          operationalStatus: "ACTIVE",
          bedSpaces: { some: {} },
        },
        select: { id: true, number: true },
      });
      rooms.sort((left, right) => compareRoomNumbers(left.number, right.number));
    } catch (error) {
      console.error("Could not load request-page room names:", error);
      roomLoadError = "Could not load room names. Please refresh the page to try again.";
    }
  }

  return (
    <>
      <main className="info-page">
        <SiteHeader />
        <section className="info-content student-portal">
          <span className="section-kicker">Request</span>
          <p className="info-intro student-maintenance-intro">
            Describe a maintenance issue and send it to the hostel team.
          </p>
          <StudentMaintenance rooms={rooms} roomLoadError={roomLoadError} />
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
