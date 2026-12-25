import { NextResponse } from "next/server";
import { connection } from "next/server";
import { getAdminContext } from "@/lib/admin";
import {
  getAdminDashboardData,
  getAdminDashboardSectionData,
} from "@/lib/admin-dashboard";
import { expireReservations } from "@/lib/reservations";

export async function GET(request) {
  await connection();
  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { error: "The dashboard is temporarily unavailable. Please try again shortly." },
      { status: 503 }
    );
  }

  try {
    const admin = await getAdminContext();
    if (!admin.user) return NextResponse.json({ error: "Sign in to access the admin dashboard." }, { status: 401 });
    if (!admin.organizationId) {
      return NextResponse.json({ error: "You do not have administrator access." }, { status: 403 });
    }

    const searchParams = request.nextUrl.searchParams;
    const periodId = searchParams.get("periodId") ?? undefined;
    const section = searchParams.get("section") ?? "overview";
    const sections = new Set(["overview", "rooms", "students", "bookings", "payments", "maintenance", "periods"]);
    if (!sections.has(section)) {
      return NextResponse.json({ error: "Choose a valid dashboard section." }, { status: 400 });
    }

    const includeSummary = section === "overview" || searchParams.get("summary") === "1";
    const includeStudents = section === "bookings" && searchParams.get("includeStudents") === "1";
    const [summary, sectionData] = await Promise.all([
      includeSummary ? getAdminDashboardData(admin, periodId) : Promise.resolve({}),
      getAdminDashboardSectionData(admin, periodId, section, includeStudents),
    ]);
    return NextResponse.json({ ...summary, ...sectionData }, {
      headers: { "Cache-Control": "private, max-age=5, stale-while-revalidate=15" },
    });
  } catch (error) {
    console.error("Could not load admin dashboard:", error);
    const code =
      typeof error?.code === "string"
        ? error.code
        : typeof error?.errorCode === "string"
          ? error.errorCode
          : null;
    if (code === "P2021" || code === "P2022") {
      return NextResponse.json(
        { error: "The dashboard is temporarily unavailable. Please try again shortly." },
        { status: 503 }
      );
    }
    if (code === "P1001" || code === "P1002" || code === "P2024") {
      return NextResponse.json(
        { error: "The dashboard is temporarily unavailable. Please try again shortly." },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: "The dashboard is temporarily unavailable. Please try again shortly." },
      { status: 503 }
    );
  }
}
