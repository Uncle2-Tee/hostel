import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin";
import { getAdminDashboardData } from "@/lib/admin-dashboard";

export async function GET(request) {
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: "Admin data is unavailable until the database is configured." }, { status: 503 });
  }

  try {
    const admin = await getAdminContext();
    if (!admin.user) return NextResponse.json({ error: "Sign in to access the admin dashboard." }, { status: 401 });
    if (!admin.organizationId) {
      return NextResponse.json({ error: "You do not have administrator access." }, { status: 403 });
    }

    const periodId = request.nextUrl.searchParams.get("periodId") ?? undefined;
    return NextResponse.json(await getAdminDashboardData(admin, periodId), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Could not load admin dashboard:", error);
    return NextResponse.json({ error: "Could not load admin data." }, { status: 503 });
  }
}
