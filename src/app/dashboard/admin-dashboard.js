"use client";

import { Fragment, useCallback, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BedDouble,
  Building2,
  CalendarDays,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  RefreshCw,
  Users,
  Wrench,
} from "lucide-react";

const sections = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "rooms", label: "Rooms & beds", icon: BedDouble },
  { id: "students", label: "Students", icon: Users },
  { id: "bookings", label: "Bookings", icon: ClipboardList },
  { id: "payments", label: "Payments", icon: CreditCard },
  { id: "maintenance", label: "Maintenance", icon: Wrench },
  { id: "periods", label: "Periods", icon: CalendarDays },
];

const money = (minorUnits) =>
  new Intl.NumberFormat("en-GH", { style: "currency", currency: "GHS" }).format(minorUnits / 100);

const date = (value) =>
  value ? new Intl.DateTimeFormat("en-GH", { dateStyle: "medium" }).format(new Date(value)) : "—";

function statusLabel(status) {
  return status.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function Status({ value }) {
  return <span className={`admin-status admin-status-${value.toLowerCase()}`}>{statusLabel(value)}</span>;
}

function EmptyState({ children }) {
  return <p className="admin-empty">{children}</p>;
}

function DataTable({ children, headings }) {
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead><tr>{headings.map((heading) => <th key={heading}>{heading}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export default function AdminDashboard({ initialData, initialError = "", initialErrorStatus = 0 }) {
  const router = useRouter();
  const [section, setSection] = useState("overview");
  const [data, setData] = useState(initialData ?? null);
  const [loadedSections, setLoadedSections] = useState(() => new Set(["overview", "periods"]));
  const [selectedPeriodId, setSelectedPeriodId] = useState(initialData?.selectedPeriodId ?? "");
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(initialError);
  const [errorStatus, setErrorStatus] = useState(initialErrorStatus);
  const [notice, setNotice] = useState("");
  const [busyAction, setBusyAction] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [studentEditor, setStudentEditor] = useState(null);
  const [roomEditorOpen, setRoomEditorOpen] = useState(false);
  const [roomFloorId, setRoomFloorId] = useState("");
  const [bookingEditorOpen, setBookingEditorOpen] = useState(false);
  const [historyStudentId, setHistoryStudentId] = useState("");
  const [historyLoadingId, setHistoryLoadingId] = useState("");
  const [studentHistoryById, setStudentHistoryById] = useState({});

  const loadDashboard = useCallback(async (
    periodId = selectedPeriodId,
    requestedSection = section,
    includeSummary = true
  ) => {
    setRefreshing(true);
    setError("");
    setErrorStatus(0);
    try {
      const params = new URLSearchParams({ section: requestedSection });
      if (periodId) params.set("periodId", periodId);
      if (includeSummary && requestedSection !== "overview") params.set("summary", "1");
      if (requestedSection === "bookings" && !loadedSections.has("students")) {
        params.set("includeStudents", "1");
      }
      const query = `?${params.toString()}`;
      const response = await fetch(`/api/admin/overview${query}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error || "Could not load the admin dashboard.");
        setErrorStatus(response.status);
        return;
      }
      setError("");
      setErrorStatus(0);
      setData((currentData) => ({ ...currentData, ...result }));
      if (result.selectedPeriodId) setSelectedPeriodId(result.selectedPeriodId);
      setLoadedSections((currentSections) => {
        const nextSections = new Set(currentSections);
        if (includeSummary) {
          nextSections.add("overview");
          nextSections.add("periods");
        }
        if (requestedSection === "rooms" && Array.isArray(result.rooms)) nextSections.add("rooms");
        if (requestedSection !== "overview") nextSections.add(requestedSection);
        if (requestedSection === "bookings" && result.students) nextSections.add("students");
        return nextSections;
      });
    } catch (loadError) {
      console.error("Could not load the admin dashboard:", loadError);
      setError("Could not load dashboard data. Check your connection and try again.");
    } finally {
      setRefreshing(false);
    }
  }, [selectedPeriodId, section, loadedSections]);

  async function runAction(action, key) {
    setBusyAction(key);
    setError("");
    setErrorStatus(0);
    setNotice("");
    try {
      const response = await fetch("/api/admin/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The admin action could not be completed.");
      setNotice(result.message);
      setStudentHistoryById({});
      await loadDashboard();
      return true;
    } catch (actionError) {
      setError(actionError.message);
      return false;
    } finally {
      setBusyAction("");
    }
  }

  async function submitStudent(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const values = Object.fromEntries(formData.entries());
    const action = studentEditor.mode === "create" ? "create-student" : "update-student";
    const success = await runAction(
      { ...values, action, userId: studentEditor.userId },
      "student-form"
    );
    if (success) setStudentEditor(null);
  }

  async function submitRoom(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const success = await runAction(
      { ...Object.fromEntries(formData.entries()), action: "create-room" },
      "room-form"
    );
    if (success) setRoomEditorOpen(false);
  }

  async function submitReservation(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const success = await runAction(
      { ...Object.fromEntries(formData.entries()), action: "create-reservation" },
      "booking-form"
    );
    if (success) setBookingEditorOpen(false);
  }

  async function submitRoomDetails(event, roomId) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    await runAction({
      action: "update-room-details",
      roomId,
      description: formData.get("description"),
    }, `${roomId}:details`);
  }

  async function uploadRoomImage(event, roomId) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusyAction(`${roomId}:image`);
    setError("");
    setErrorStatus(0);
    setNotice("");
    try {
      const response = await fetch(`/api/admin/rooms/${encodeURIComponent(roomId)}/images`, {
        method: "POST",
        body: new FormData(form),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not upload the room photo.");
      form.reset();
      setNotice(result.message);
      await loadDashboard(selectedPeriodId, "rooms", true);
    } catch (uploadError) {
      setError(uploadError.message);
    } finally {
      setBusyAction("");
    }
  }

  async function toggleBookingHistory(studentId) {
    if (historyStudentId === studentId) {
      setHistoryStudentId("");
      return;
    }

    setHistoryStudentId(studentId);
    if (studentHistoryById[studentId]) return;

    setHistoryLoadingId(studentId);
    setError("");
    setErrorStatus(0);
    try {
      const response = await fetch(`/api/admin/students/${encodeURIComponent(studentId)}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not load student booking history.");
      setStudentHistoryById((history) => ({
        ...history,
        [studentId]: result.student.bookings,
      }));
    } catch (historyError) {
      setError(historyError.message);
    } finally {
      setHistoryLoadingId("");
    }
  }

  async function signOut() {
    setSigningOut(true);
    setError("");
    setErrorStatus(0);
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not sign out.");
      router.push("/login?next=%2Fdashboard");
    } catch (signOutError) {
      setError(signOutError.message);
      setSigningOut(false);
    }
  }

  const pageTitle = sections.find((item) => item.id === section)?.label ?? "Overview";
  const stats = data?.stats;
  const assignableBedSpaces = data?.rooms.flatMap((room) =>
    room.operationalStatus === "ACTIVE"
      ? room.bedSpaces
          .filter((bed) => bed.status === "AVAILABLE")
          .map((bed) => ({ ...bed, roomNumber: room.number }))
      : []
  ) ?? [];
  const assignablePeriods = data?.periods.filter(
    (period) => period.status === "ACTIVE" && new Date(period.endsAt) > new Date()
  ) ?? [];

  return (
    <main className="dashboard-page admin-dashboard">
      <aside className="dashboard-sidebar admin-sidebar">
        <Link href="/" className="brand">
          <span className="brand-mark"><Building2 size={20} /></span>
          <span>Hostel<span>Sync</span></span>
        </Link>
        <nav className="sidebar-nav" aria-label="Admin dashboard sections">
          {sections.map(({ id, label, icon: Icon }) => (
            <button
              className={section === id ? "active" : ""}
              type="button"
              key={id}
              aria-current={section === id ? "page" : undefined}
              onClick={() => {
                setSection(id);
                if (!loadedSections.has(id)) {
                  loadDashboard(selectedPeriodId, id, false);
                }
              }}
            >
              <Icon size={18} /><span>{label}</span>
            </button>
          ))}
        </nav>
      </aside>

      <section className="dashboard-main">
        <header className="dashboard-top">
          <div>
            <h1>{section === "overview" && data ? `Welcome, ${data.admin.firstName}` : pageTitle}</h1>
            <p>{data ? `${data.organizationName} · Hostel administration${data.selectedPeriodName ? ` · ${data.selectedPeriodName}` : ""}` : "Hostel administration"}</p>
          </div>
          <div className="admin-header-actions">
            {data?.periods.length > 0 && (
              <label className="admin-period-picker">
                <span>Accommodation period</span>
                <select
                  aria-label="Select accommodation period"
                  value={selectedPeriodId}
                  disabled={refreshing}
                  onChange={(event) => {
                    const periodId = event.target.value;
                    setSelectedPeriodId(periodId);
                    const nextLoadedSections = new Set(["overview", "periods"]);
                    if (loadedSections.has("students")) nextLoadedSections.add("students");
                    setLoadedSections(nextLoadedSections);
                    loadDashboard(periodId, section, true);
                  }}
                >
                  {data.periods.map((period) => (
                    <option key={period.id} value={period.id}>{period.name}</option>
                  ))}
                </select>
              </label>
            )}
            <button
              className="btn btn-ghost admin-refresh"
              type="button"
              onClick={loadDashboard}
              disabled={refreshing}
            >
              <RefreshCw size={16} className={refreshing ? "admin-spinning" : ""} />
              <span>Refresh</span>
            </button>
            <button className="btn btn-ghost admin-sign-out" type="button" onClick={signOut} disabled={signingOut}>
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </header>

        {error && (
          <div className={`admin-alert ${errorStatus === 401 || errorStatus === 403 ? "admin-alert-access" : ""}`} role="alert">
            <strong>{errorStatus === 401 ? "Sign-in required" : errorStatus === 403 ? "Administrator access required" : "Dashboard unavailable"}</strong>
            <p>{error}</p>
            {(errorStatus === 401 || errorStatus === 403) && <Link href="/login?next=%2Fdashboard">Go to sign in</Link>}
            {errorStatus === 503 && <p>Configure the database and grant your account the ADMIN organization role to use this dashboard.</p>}
          </div>
        )}
        {notice && <p className="admin-notice" role="status">{notice}</p>}

        {roomEditorOpen && (
          <div className="admin-modal-backdrop">
            <form className="admin-modal admin-modal-compact" role="dialog" aria-modal="true" aria-labelledby="room-modal-title" onSubmit={submitRoom}>
              <h2 id="room-modal-title">Add room</h2>
              <div className="admin-form-grid">
                <label className="admin-form-full">Room number<input name="number" maxLength={32} autoFocus required placeholder="e.g. 101" /></label>
                <label className="admin-form-full">Floor
                  <select name="floorId" value={roomFloorId} onChange={(event) => setRoomFloorId(event.target.value)} required>
                    {(data?.roomOptions?.floors ?? []).map((floor) => (
                      <option key={floor.id} value={floor.id}>{floor.hostelName} · {floor.blockName} · Floor {floor.number}</option>
                    ))}
                  </select>
                </label>
                <label className="admin-form-full">Room category
                  <select
                    key={roomFloorId}
                    name="categoryId"
                    required
                    defaultValue={data?.roomOptions?.categories.find((category) => category.hostelId === data.roomOptions.floors.find((floor) => floor.id === roomFloorId)?.hostelId)?.id ?? ""}
                  >
                    {(data?.roomOptions?.categories ?? [])
                      .filter((category) => category.hostelId === data?.roomOptions?.floors.find((floor) => floor.id === roomFloorId)?.hostelId)
                      .map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                  </select>
                </label>
                <label>Bed spaces<input name="capacity" type="number" min="1" max="50" step="1" required placeholder="e.g. 4" /></label>
                <label>Price per bed (GH₵)<input name="priceGhs" type="number" min="0.01" max="21474836.47" step="0.01" required placeholder="e.g. 2800.00" /></label>
              </div>
              {!data?.roomOptions?.floors.length && <p className="admin-modal-error">Set up a hostel floor before adding a room.</p>}
              {!!data?.roomOptions?.floors.length && !data.roomOptions.categories.some((category) => category.hostelId === data.roomOptions.floors.find((floor) => floor.id === roomFloorId)?.hostelId) && (
                <p className="admin-modal-error">Create a room category for this hostel before adding a room.</p>
              )}
              {error && <p className="admin-modal-error" role="alert">{error}</p>}
              <div className="admin-modal-actions">
                <button className="btn btn-ghost" type="button" onClick={() => setRoomEditorOpen(false)}>Cancel</button>
                <button className="btn btn-primary" type="submit" disabled={busyAction === "room-form" || !data?.roomOptions?.floors.length || !data.roomOptions.categories.some((category) => category.hostelId === data.roomOptions.floors.find((floor) => floor.id === roomFloorId)?.hostelId)}>
                  {busyAction === "room-form" ? "Creating…" : "Create room"}
                </button>
              </div>
            </form>
          </div>
        )}

        {studentEditor && (
          <div className="admin-modal-backdrop">
            <form className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="student-modal-title" onSubmit={submitStudent}>
              <h2 id="student-modal-title">{studentEditor.mode === "create" ? "Add student" : "Edit student"}</h2>
              <div className="admin-form-grid">
                <label>First name<input name="firstName" defaultValue={studentEditor.firstName} maxLength={80} autoFocus required placeholder="e.g. Ama" /></label>
                <label>Last name<input name="lastName" defaultValue={studentEditor.lastName} maxLength={80} required placeholder="e.g. Mensah" /></label>
                <label>Email<input name="email" type="email" defaultValue={studentEditor.email} maxLength={254} required placeholder="e.g. ama.mensah@example.com" /></label>
                <label>Student number<input name="studentNumber" defaultValue={studentEditor.studentNumber} maxLength={80} required placeholder="e.g. Dxxxxxxxxx" /></label>
                <label>Phone<input name="phone" type="tel" defaultValue={studentEditor.phone} maxLength={40} placeholder="e.g. 024 123 4567" /></label>
                <label>Institution<input name="institution" defaultValue={studentEditor.institution} maxLength={160} placeholder="e.g. University of Cape Coast" /></label>
                <label>Programme<input name="programme" defaultValue={studentEditor.programme} maxLength={160} placeholder="e.g. Computer Science" /></label>
                <label>Academic level<input name="academicLevel" defaultValue={studentEditor.academicLevel} maxLength={80} placeholder="e.g. Level 300" /></label>
                <label className="admin-form-full">
                  {studentEditor.mode === "create" ? "Initial password" : "Reset password (optional)"}
                  <input name="password" type="password" minLength={8} maxLength={128} autoComplete="new-password" required={studentEditor.mode === "create"} placeholder="At least 8 characters" />
                  <small>{studentEditor.mode === "create" ? "Use at least 8 characters and share the initial sign-in password with the student securely." : "Leave blank to keep the current password. Resetting it signs the student out of all sessions."}</small>
                </label>
              </div>
              {error && <p className="admin-modal-error" role="alert">{error}</p>}
              <div className="admin-modal-actions">
                <button className="btn btn-ghost" type="button" onClick={() => setStudentEditor(null)}>Cancel</button>
                <button className="btn btn-primary" type="submit" disabled={busyAction === "student-form"}>{busyAction === "student-form" ? "Saving…" : "Save student"}</button>
              </div>
            </form>
          </div>
        )}

        {bookingEditorOpen && (
          <div className="admin-modal-backdrop">
            <form className="admin-modal admin-modal-compact" role="dialog" aria-modal="true" aria-labelledby="booking-modal-title" onSubmit={submitReservation}>
              <h2 id="booking-modal-title">Create reservation</h2>
              <p>Creates a 48-hour reservation for an active student and available bed space.</p>
              <label>Student
                <select name="userId" autoFocus required defaultValue="">
                  <option value="" disabled>Select a student</option>
                  {data.students.filter((student) => student.status === "ACTIVE").map((student) => (
                    <option key={student.id} value={student.id}>{student.firstName} {student.lastName} · {student.student.studentNumber}</option>
                  ))}
                </select>
              </label>
              <label>Accommodation period
                <select
                  name="periodId"
                  required
                  defaultValue={assignablePeriods.find((period) => period.id === selectedPeriodId)?.id ?? assignablePeriods[0]?.id ?? ""}
                >
                  {assignablePeriods.length ? assignablePeriods.map((period) => (
                    <option key={period.id} value={period.id}>{period.name}</option>
                  )) : <option value="" disabled>No active periods</option>}
                </select>
              </label>
              <label>Available bed space
                <select name="bedSpaceId" required defaultValue="">
                  <option value="" disabled>Select a bed space</option>
                  {assignableBedSpaces.map((bed) => (
                    <option key={bed.id} value={bed.id}>Room {bed.roomNumber} · Bed {bed.code} · {money(bed.pricePaisa)}</option>
                  ))}
                </select>
              </label>
              {error && <p className="admin-modal-error" role="alert">{error}</p>}
              <div className="admin-modal-actions">
                <button className="btn btn-ghost" type="button" onClick={() => setBookingEditorOpen(false)}>Cancel</button>
                <button className="btn btn-primary" type="submit" disabled={busyAction === "booking-form" || !assignablePeriods.length || !assignableBedSpaces.length || !data.students.some((student) => student.status === "ACTIVE")}>
                  {busyAction === "booking-form" ? "Creating…" : "Create reservation"}
                </button>
              </div>
            </form>
          </div>
        )}

        {data && !loadedSections.has(section) ? (
          <div className="admin-loading">
            {refreshing ? `Loading ${pageTitle.toLowerCase()}…` : `${pageTitle} data is not available.`}
          </div>
        ) : data ? (
          <>
            {section === "overview" && (
              <>
                <div className="metric-grid admin-metrics">
                  <article className="metric-card"><span>Rooms</span><strong>{stats.rooms}</strong><small>{stats.capacity} total bed spaces</small></article>
                  <article className="metric-card"><span>Available spaces</span><strong>{stats.availableSpaces}</strong><small>{stats.reservedSpaces} reserved · {stats.paidSpaces} paid</small></article>
                  <article className="metric-card"><span>Students in period</span><strong>{stats.students}</strong><small>With a booking for {data.selectedPeriodName || "all periods"}</small></article>
                  <article className="metric-card"><span>Active bookings</span><strong>{stats.activeBookings}</strong><small>Reserved or confirmed</small></article>
                  <article className="metric-card"><span>Payments received</span><strong>{money(stats.paidAmountMinor)}</strong><small>{stats.paidPaymentCount} received · {stats.openPaymentCount} open records</small></article>
                  <article className="metric-card"><span>Open maintenance</span><strong>{stats.openMaintenance}</strong><small>Requests needing attention</small></article>
                </div>
              </>
            )}

            {section === "rooms" && (
              <section className="panel admin-section">
                <div className="admin-section-heading">
                  <div><h2>Rooms and bed spaces</h2><p>Manage availability and maintenance holds.</p></div>
                  <button
                    className="btn btn-primary"
                    type="button"
                    onClick={() => {
                      setRoomFloorId(data.roomOptions.floors[0]?.id ?? "");
                      setRoomEditorOpen(true);
                    }}
                  >
                    Add room
                  </button>
                </div>
                {data.rooms.length ? (
                  <div className="admin-room-grid">
                    {data.rooms.map((room) => (
                      <details className="admin-room-card" key={room.id}>
                        <summary className="admin-room-card-summary">
                          <div>
                            <h3>Room {room.number}</h3>
                            <span>{room.category.name} · Capacity {room.capacity}</span>
                          </div>
                        </summary>
                        <div className="admin-room-card-content">
                          <div className="admin-room-card-heading">
                            <span>Room details and bed spaces</span>
                            <button
                              className="admin-link-button"
                              type="button"
                              disabled={busyAction === `${room.id}:add`}
                              onClick={() => runAction({ action: "add-bed-space", roomId: room.id }, `${room.id}:add`)}
                            >
                              Add bed
                            </button>
                          </div>
                          <form
                            className="admin-room-details"
                            onSubmit={(event) => submitRoomDetails(event, room.id)}
                          >
                            <label htmlFor={`room-description-${room.id}`}>Description</label>
                            <textarea
                              id={`room-description-${room.id}`}
                              name="description"
                              defaultValue={room.description ?? ""}
                              maxLength={1200}
                              rows={3}
                              placeholder="Describe the room, amenities, and other useful details."
                            />
                            <div className="admin-room-details-footer">
                              <small>Shown with the room on the public listing.</small>
                              <button
                                className="btn btn-ghost"
                                type="submit"
                                disabled={busyAction === `${room.id}:details`}
                              >
                                {busyAction === `${room.id}:details` ? "Saving…" : "Save details"}
                              </button>
                            </div>
                          </form>
                          <div className="admin-room-photos">
                            <div className="admin-room-photos-heading">
                              <strong>Room photos</strong>
                              <span>{room.images.length} / 10</span>
                            </div>
                            {room.images.length ? (
                              <div className="admin-room-image-grid">
                                {room.images.map((image, index) => (
                                  <Image
                                    key={image.id}
                                    src={image.url}
                                    alt={`Room ${room.number}, photo ${index + 1}`}
                                    width={180}
                                    height={120}
                                    sizes="(max-width: 620px) 40vw, 180px"
                                  />
                                ))}
                              </div>
                            ) : <p className="admin-room-photo-empty">No photos uploaded yet.</p>}
                            {room.images.length < 10 ? (
                              <form className="admin-room-upload" onSubmit={(event) => uploadRoomImage(event, room.id)}>
                                <label>
                                  Add a photo
                                  <input
                                    type="file"
                                    name="image"
                                    accept="image/jpeg,image/png,image/webp"
                                    required
                                    disabled={busyAction === `${room.id}:image`}
                                  />
                                </label>
                                <button
                                  className="btn btn-ghost"
                                  type="submit"
                                  disabled={busyAction === `${room.id}:image`}
                                >
                                  {busyAction === `${room.id}:image` ? "Uploading…" : "Upload photo"}
                                </button>
                                <small>JPEG, PNG, or WebP · up to 4 MB</small>
                              </form>
                            ) : <p className="admin-room-photo-empty">Photo limit reached for this room.</p>}
                          </div>
                          {room.bedSpaces.length ? room.bedSpaces.map((bed) => {
                            const editable = ["AVAILABLE", "MAINTENANCE", "BLOCKED"].includes(bed.status);
                            return (
                              <div className="admin-bed-row" key={bed.id}>
                                <div className="admin-bed-info">
                                  <span>Bed {bed.code}</span>
                                  <strong>{money(bed.pricePaisa)}</strong>
                                </div>
                                <div className="admin-bed-controls">
                                  {editable ? (
                                    <select
                                      aria-label={`Set status for room ${room.number}, bed ${bed.code}`}
                                      value={bed.status}
                                      disabled={busyAction === bed.id}
                                      onChange={(event) => runAction({
                                        action: "bed-space-status",
                                        bedSpaceId: bed.id,
                                        status: event.target.value,
                                      }, bed.id)}
                                    >
                                      <option value="AVAILABLE">Available</option>
                                      <option value="MAINTENANCE">Maintenance</option>
                                      <option value="BLOCKED">Blocked</option>
                                    </select>
                                  ) : <Status value={bed.status} />}
                                  {editable && room.capacity > 1 && (
                                    <button
                                      className="admin-link-button admin-danger-link"
                                      type="button"
                                      disabled={busyAction === `${bed.id}:remove`}
                                      onClick={() => {
                                        if (window.confirm(`Remove bed ${bed.code} from room ${room.number}?`)) {
                                          runAction({ action: "remove-bed-space", bedSpaceId: bed.id }, `${bed.id}:remove`);
                                        }
                                      }}
                                    >
                                      Remove
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          }) : <EmptyState>No bed spaces configured for this room.</EmptyState>}
                        </div>
                      </details>
                    ))}
                  </div>
                ) : <EmptyState>No rooms have been configured.</EmptyState>}
              </section>
            )}

            {section === "students" && (
              <section className="panel admin-section">
                <div className="admin-section-heading">
                  <div><h2>Current residents</h2><p>Students with a paid booking and an active hostel allocation.</p></div>
                </div>
                {data.residentStudents.length ? (
                  <DataTable headings={["Student", "Index number", "Room / bed", "Period", "Payment", "Staying since", "Account", "Actions"]}>
                    {data.residentStudents.map((student) => (
                      <Fragment key={student.id}>
                      <tr>
                        <td>
                          {student.firstName} {student.lastName}
                          <small className="admin-table-detail">{student.email}</small>
                        </td>
                        <td>{student.student.studentNumber}</td>
                        <td>Room {student.currentStay.bedSpace.room.number} · Bed {student.currentStay.bedSpace.code}</td>
                        <td>{student.currentStay.period.name}</td>
                        <td>
                          <Status value="PAID" />
                          <small className="admin-table-detail">{money(student.currentStay.amountMinor)}</small>
                        </td>
                        <td>{date(student.currentStay.allocation.allocatedAt)}</td>
                        <td><Status value={student.status} /></td>
                        <td>
                          <div className="admin-student-actions">
                            <button
                              className="admin-link-button"
                              type="button"
                              disabled={student.isAdmin}
                              onClick={() => setStudentEditor({
                                mode: "edit",
                                userId: student.id,
                                firstName: student.firstName,
                                lastName: student.lastName,
                                email: student.email,
                                studentNumber: student.student.studentNumber,
                                phone: student.phone ?? "",
                                institution: student.student.institution ?? "",
                                programme: student.student.programme ?? "",
                                academicLevel: student.student.academicLevel ?? "",
                              })}
                            >
                              Edit
                            </button>
                            <button
                              className="admin-link-button"
                              type="button"
                              aria-expanded={historyStudentId === student.id}
                              onClick={() => toggleBookingHistory(student.id)}
                            >
                              {historyStudentId === student.id ? "Hide history" : historyLoadingId === student.id ? "Loading…" : "Booking history"}
                            </button>
                            {student.isAdmin ? <span className="admin-protected">Admin</span> : (
                              <button
                                className={`admin-link-button ${student.status === "ACTIVE" ? "admin-danger-link" : ""}`}
                                type="button"
                                disabled={busyAction === student.id}
                                onClick={() => runAction({
                                  action: "student-status",
                                  userId: student.id,
                                  status: student.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE",
                                }, student.id)}
                              >
                                {student.status === "ACTIVE" ? "Suspend" : "Restore"}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                      {historyStudentId === student.id && (
                        <tr className="admin-history-row">
                          <td colSpan={8}>
                            <strong>Recent bookings for {student.firstName} {student.lastName}</strong>
                            {historyLoadingId === student.id ? (
                              <p className="admin-empty">Loading booking history…</p>
                            ) : studentHistoryById[student.id]?.length ? (
                              <div className="admin-history-list">
                                {studentHistoryById[student.id].map((booking) => (
                                  <div key={booking.id}>
                                    <span>{booking.reference} · Room {booking.bedSpace.room.number}, bed {booking.bedSpace.code}</span>
                                    <span>{booking.period.name} · {date(booking.createdAt)} · {money(booking.amountMinor)}</span>
                                    <Status value={booking.status} />
                                  </div>
                                ))}
                              </div>
                            ) : studentHistoryById[student.id] ? (
                              <p className="admin-empty">No booking history for this student.</p>
                            ) : <p className="admin-empty">Booking history is not loaded.</p>}
                          </td>
                        </tr>
                      )}
                      </Fragment>
                    ))}
                  </DataTable>
                ) : <EmptyState>No current residents have a paid booking and active hostel allocation.</EmptyState>}
              </section>
            )}

            {section === "bookings" && (
              <section className="panel admin-section">
                <div className="admin-section-heading">
                  <div><h2>Bookings and reservations</h2><p>Create, confirm, cancel, or reassign active reservations.</p></div>
                  <button className="btn btn-primary" type="button" onClick={() => setBookingEditorOpen(true)}>Create reservation</button>
                </div>
                {data.bookings.length ? (
                  <DataTable headings={["Reference", "Student", "Room", "Period", "Amount", "Status", "Manage reservation"]}>
                    {data.bookings.map((booking) => (
                      <tr key={booking.id}>
                        <td>{booking.reference}</td>
                        <td>{booking.student.firstName} {booking.student.lastName}</td>
                        <td>Room {booking.bedSpace.room.number} · Bed {booking.bedSpace.code}</td>
                        <td>{booking.period.name}</td>
                        <td>{money(booking.amountMinor)}</td>
                        <td><Status value={booking.status} /></td>
                        <td>
                          {["RESERVED", "CONFIRMED"].includes(booking.status) ? (
                            <div className="admin-booking-actions">
                              {booking.status === "RESERVED" && (
                                <button
                                  className="admin-link-button"
                                  type="button"
                                  disabled={busyAction === booking.id}
                                  onClick={() => runAction({ action: "booking-status", bookingId: booking.id, status: "CONFIRMED" }, booking.id)}
                                >
                                  Confirm
                                </button>
                              )}
                              <button
                                className="admin-link-button admin-danger-link"
                                type="button"
                                disabled={busyAction === booking.id}
                                onClick={() => {
                                  if (window.confirm(`Cancel reservation ${booking.reference}?`)) {
                                    runAction({ action: "booking-status", bookingId: booking.id, status: "CANCELLED" }, booking.id);
                                  }
                                }}
                              >
                                Cancel
                              </button>
                              <select
                                aria-label={`Change period for reservation ${booking.reference}`}
                                defaultValue={booking.accommodationPeriodId}
                                disabled={busyAction === booking.id}
                                onChange={(event) => {
                                  const periodId = event.currentTarget.value;
                                  if (
                                    periodId !== booking.accommodationPeriodId &&
                                    window.confirm(`Move reservation ${booking.reference} to ${data.periods.find((period) => period.id === periodId)?.name ?? "the selected period"}?`)
                                  ) {
                                    runAction({ action: "reservation-period", bookingId: booking.id, periodId }, booking.id);
                                  }
                                  event.currentTarget.value = booking.accommodationPeriodId;
                                }}
                              >
                                <option value={booking.accommodationPeriodId}>{booking.period.name}</option>
                                {assignablePeriods
                                  .filter((period) => period.id !== booking.accommodationPeriodId)
                                  .map((period) => (
                                    <option key={period.id} value={period.id}>{period.name}</option>
                                  ))}
                              </select>
                              <select
                                aria-label={`Assign a different bed for booking ${booking.reference}`}
                                defaultValue=""
                                disabled={busyAction === booking.id || assignableBedSpaces.length === 0}
                                onChange={(event) => {
                                  const bedSpaceId = event.target.value;
                                  if (bedSpaceId) {
                                    const targetBed = assignableBedSpaces.find((bed) => bed.id === bedSpaceId);
                                    if (
                                      window.confirm(
                                        `Reassign reservation ${booking.reference} to Room ${targetBed?.roomNumber}, Bed ${targetBed?.code}?`
                                      )
                                    ) {
                                      runAction({ action: "assign-reservation", bookingId: booking.id, bedSpaceId }, booking.id);
                                    }
                                    event.target.value = "";
                                  }
                                }}
                              >
                                <option value="">Reassign bed…</option>
                                {assignableBedSpaces
                                  .filter((bed) => bed.id !== booking.bedSpace.id)
                                  .map((bed) => (
                                    <option key={bed.id} value={bed.id}>Room {bed.roomNumber} · Bed {bed.code}</option>
                                  ))}
                              </select>
                            </div>
                          ) : "—"}
                        </td>
                      </tr>
                    ))}
                  </DataTable>
                ) : <EmptyState>No bookings have been made yet.</EmptyState>}
              </section>
            )}

            {section === "payments" && (
              <section className="panel admin-section">
                <div className="admin-section-heading"><h2>Payment records</h2><p>Payment processing is not enabled; this view reports recorded transactions only.</p></div>
                {data.payments.length ? (
                  <DataTable headings={["Payment reference", "Booking", "Student", "Room", "Amount", "Status", "Date"]}>
                    {data.payments.map((payment) => (
                      <tr key={payment.id}>
                        <td>{payment.reference}</td>
                        <td>{payment.booking.reference}</td>
                        <td>{payment.booking.student.firstName} {payment.booking.student.lastName}</td>
                        <td>Room {payment.booking.bedSpace.room.number}</td>
                        <td>{money(payment.amountMinor)}</td>
                        <td><Status value={payment.status} /></td>
                        <td>{date(payment.createdAt)}</td>
                      </tr>
                    ))}
                  </DataTable>
                ) : <EmptyState>No payment records yet. Payment processing is not currently enabled.</EmptyState>}
              </section>
            )}

            {section === "maintenance" && (
              <section className="panel admin-section">
                <div className="admin-section-heading"><h2>Maintenance requests</h2><p>Track repair requests through to resolution.</p></div>
                {data.maintenanceRequests.length ? (
                  <DataTable headings={["Request", "Room", "Priority", "Status", "Update status"]}>
                    {data.maintenanceRequests.map((request) => (
                      <tr key={request.id}>
                        <td><strong>{request.title}</strong><small className="admin-table-detail">{request.description}</small></td>
                        <td>Room {request.room.number}</td>
                        <td><Status value={request.priority} /></td>
                        <td><Status value={request.status} /></td>
                        <td>
                          <select
                            aria-label={`Update status for ${request.title}`}
                            value={request.status}
                            disabled={busyAction === request.id}
                            onChange={(event) => runAction({
                              action: "maintenance-status",
                              requestId: request.id,
                              status: event.target.value,
                            }, request.id)}
                          >
                            {["SUBMITTED", "UNDER_REVIEW", "ASSIGNED", "IN_PROGRESS", "RESOLVED", "CLOSED"].map((status) => (
                              <option key={status} value={status}>{statusLabel(status)}</option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </DataTable>
                ) : <EmptyState>No maintenance requests have been submitted.</EmptyState>}
              </section>
            )}

            {section === "periods" && (
              <section className="panel admin-section">
                <div className="admin-section-heading"><h2>Accommodation periods</h2><p>Only one period can be active at a time.</p></div>
                {data.periods.length ? (
                  <DataTable headings={["Period", "Starts", "Ends", "Status", "Action"]}>
                    {data.periods.map((period) => (
                      <tr key={period.id}>
                        <td>{period.name}</td>
                        <td>{date(period.startsAt)}</td>
                        <td>{date(period.endsAt)}</td>
                        <td><Status value={period.status} /></td>
                        <td>
                          <button
                            className="admin-link-button"
                            type="button"
                            disabled={busyAction === period.id || period.status === "ACTIVE"}
                            onClick={() => runAction({ action: "period-status", periodId: period.id, status: "ACTIVE" }, period.id)}
                          >
                            Activate
                          </button>
                          {period.status === "ACTIVE" && (
                            <button
                              className="admin-link-button admin-danger-link"
                              type="button"
                              disabled={busyAction === period.id}
                              onClick={() => runAction({ action: "period-status", periodId: period.id, status: "INACTIVE" }, period.id)}
                            >
                              Deactivate
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </DataTable>
                ) : <EmptyState>No accommodation periods configured.</EmptyState>}
              </section>
            )}
          </>
        ) : !error ? (
          <div className="admin-loading">Dashboard data is not available.</div>
        ) : null}
      </section>
    </main>
  );
}
