import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import AdminDashboard from "./admin-dashboard";
import { getAdminContext } from "@/lib/admin";
import { getAdminDashboardData } from "@/lib/admin-dashboard";
import SiteFooter from "@/components/site-footer";

export const metadata = { title: "Administrator Dashboard" };

function DashboardLoading() {
  return (
    <main className="dashboard-page admin-dashboard">
      <section className="dashboard-main"><div className="admin-loading">Loading administration data…</div></section>
    </main>
  );
}

async function DashboardContent() {
  await cookies();
  if (!process.env.DATABASE_URL) {
    return (
      <AdminDashboard
        initialError="Admin data is unavailable until the database is configured."
        initialErrorStatus={503}
      />
    );
  }

  let admin;
  let accessError = "";
  try {
    admin = await getAdminContext();
  } catch (error) {
    console.error("Could not verify admin dashboard access:", error);
    accessError = "Could not verify administrator access. Check the database configuration.";
  }
  if (accessError) {
    return <AdminDashboard initialError={accessError} initialErrorStatus={503} />;
  }

  if (!admin.user) redirect("/login?next=%2Fdashboard");
  if (!admin.organizationId) {
    return (
      <AdminDashboard
        initialError="Your account does not have the ADMIN role for this hostel."
        initialErrorStatus={403}
      />
    );
  }

  let dashboardData;
  let dashboardError = "";
  try {
    dashboardData = await getAdminDashboardData(admin);
  } catch (error) {
    console.error("Could not load admin dashboard:", error);
    dashboardError = "Could not load admin data. Check the database configuration and try again.";
  }

  if (dashboardError) {
    return <AdminDashboard initialError={dashboardError} initialErrorStatus={503} />;
  }
  return <AdminDashboard initialData={dashboardData} />;
}

export default function DashboardPage() {
  return (
    <>
      <Suspense fallback={<DashboardLoading />}>
        <DashboardContent />
      </Suspense>
      <SiteFooter />
    </>
  );
}
