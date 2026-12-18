import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LogOut } from "lucide-react";
import AdminDashboard from "./admin-dashboard";
import { getAdminContext } from "@/lib/admin";
import { getAdminDashboardData } from "@/lib/admin-dashboard";

export const metadata = { title: "Administrator Dashboard" };

function DashboardLoading() {
  return (
    <main className="dashboard-page admin-dashboard" aria-busy="true">
      <aside className="dashboard-sidebar admin-sidebar" aria-hidden="true">
        <div className="admin-loading-brand">
          <span className="brand-mark" />
          <span className="admin-skeleton admin-skeleton-brand" />
        </div>
        <nav className="sidebar-nav">
          {["Overview", "Rooms & beds", "Students", "Bookings", "Payments", "Maintenance", "Periods"].map((label) => (
            <span className="admin-loading-nav-item" key={label}>
              <span className="admin-skeleton admin-skeleton-nav-icon" aria-hidden="true" />
              <span className="admin-loading-nav-label">{label}</span>
            </span>
          ))}
        </nav>
        <div className="admin-mobile-menu-button admin-mobile-menu-button-loading" aria-hidden="true">
          <span className="admin-mobile-current">
            <span className="admin-skeleton admin-skeleton-nav-icon" />
            <span>Loading dashboard</span>
          </span>
        </div>
        <span className="admin-sign-out admin-sign-out-loading">
          <LogOut size={18} aria-hidden="true" />
          <span>Sign out</span>
        </span>
      </aside>
      <section className="dashboard-main">
        <header className="dashboard-top">
          <div>
            <h1>Overview</h1>
            <p>Hostel administration</p>
          </div>
          <div className="admin-loading-actions">
            <label className="admin-period-picker">
              <span>Accommodation period</span>
              <span className="admin-skeleton admin-skeleton-period" aria-hidden="true" />
            </label>
          </div>
        </header>
        <section className="metric-grid admin-metrics admin-loading-metrics" aria-hidden="true">
          {Array.from({ length: 6 }, (_, index) => (
            <article className="metric-card admin-loading-card" key={index}>
              <span className="admin-skeleton admin-skeleton-label" />
              <span className="admin-skeleton admin-skeleton-value" />
              <span className="admin-skeleton admin-skeleton-detail" />
            </article>
          ))}
        </section>
        <p className="admin-loading-status" role="status">Loading dashboard</p>
      </section>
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
    <Suspense fallback={<DashboardLoading />}>
      <DashboardContent />
    </Suspense>
  );
}
