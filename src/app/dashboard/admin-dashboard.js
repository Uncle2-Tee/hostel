"use client";

import { Children, cloneElement, Fragment, isValidElement, useCallback, useEffect, useRef, useState } from "react";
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
  LogOut,
  Menu,
  Trash2,
  Upload,
  Users,
  Wrench,
  X,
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

const maintenanceStatuses = ["UNDER_REVIEW", "RESOLVED"];

const money = (minorUnits) =>
  new Intl.NumberFormat("en-GH", { style: "currency", currency: "GHS" }).format(minorUnits / 100);

const date = (value) =>
  value ? new Intl.DateTimeFormat("en-GH", { dateStyle: "medium" }).format(new Date(value)) : "—";

const dateInputValue = (value) => {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().slice(0, 10);
};

const dateTime = (value) =>
  value
    ? new Intl.DateTimeFormat("en-GH", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value))
    : "—";

const reservationExpiry = (value) =>
  value
    ? `Unpaid hold expires ${new Intl.DateTimeFormat("en-GH", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(value))}`
    : "";

async function readJsonResponse(response, operation) {
  const responseBody = await response.text();
  if (!responseBody.trim()) {
    throw new Error(`${operation} returned an empty response (HTTP ${response.status}).`);
  }

  try {
    return JSON.parse(responseBody);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`${operation} returned invalid JSON (HTTP ${response.status}).`);
    }
    throw error;
  }
}

function statusLabel(status) {
  return status.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function Status({ value }) {
  return <span className={`admin-status admin-status-${value.toLowerCase()}`}>{statusLabel(value)}</span>;
}

function EmptyState({ children }) {
  return <p className="admin-empty">{children}</p>;
}

function getRoomGroups(rooms) {
  const blocks = new Map();
  for (const room of rooms) {
    const blockName = room.blockName || "Unassigned block";
    const floorNumber = Number.isInteger(room.floorNumber) ? room.floorNumber : 0;
    if (!blocks.has(blockName)) blocks.set(blockName, new Map());

    const floors = blocks.get(blockName);
    if (!floors.has(floorNumber)) floors.set(floorNumber, []);
    floors.get(floorNumber).push(room);
  }

  return Array.from(blocks, ([name, floors]) => ({
    name,
    floors: Array.from(floors, ([number, floorRooms]) => ({
      number,
      rooms: floorRooms,
    })).sort((left, right) => left.number - right.number),
  })).sort((left, right) =>
    left.name.localeCompare(right.name, undefined, { numeric: true })
  );
}

function getFloorLabel(number) {
  if (number === 0) return "Ground floor";
  if (number === 1) return "First floor";
  if (number === 2) return "Second floor";
  return `Floor ${number}`;
}

function DataTable({ children, headings }) {
  function addMobileLabels(rows) {
    return Children.map(rows, (row) => {
      if (!isValidElement(row)) return row;
      if (row.type === Fragment) {
        return cloneElement(row, undefined, addMobileLabels(row.props.children));
      }
      if (row.type !== "tr") return row;

      let columnIndex = 0;
      const cells = Children.map(row.props.children, (cell) => {
        if (!isValidElement(cell) || cell.type !== "td") return cell;
        const label = headings[columnIndex];
        columnIndex += Number(cell.props.colSpan ?? 1);
        return cell.props.colSpan ? cell : cloneElement(cell, { "data-label": label });
      });

      return cloneElement(row, undefined, cells);
    });
  }

  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead><tr>{headings.map((heading) => <th key={heading}>{heading}</th>)}</tr></thead>
        <tbody>{addMobileLabels(children)}</tbody>
      </table>
    </div>
  );
}

const sectionSkeletons = {
  rooms: {
    title: "Rooms and bed spaces",
    description: "Manage availability and maintenance holds.",
    kind: "rooms",
    action: "Add room",
  },
  students: {
    title: "Current residents",
    description: "Students with a paid booking and an active hostel allocation.",
    headings: ["Student", "Index number", "Room / bed", "Period", "Payment", "Staying since", "Account", "Actions"],
  },
  bookings: {
    title: "Bookings and reservations",
    description: "View active student reservations and confirmed bookings.",
    headings: ["Reference", "Student", "Room", "Period", "Amount", "Status"],
  },
  payments: {
    title: "Payment records",
    description: "Payment processing is not enabled; this view reports recorded transactions only.",
    headings: ["Payment reference", "Student", "Room", "Amount", "Status", "Date & time"],
  },
  maintenance: {
    title: "Maintenance requests",
    description: "Track repair requests through to resolution.",
    headings: ["Request", "Student", "Room", "Status", "Update status"],
  },
};

function AdminSectionSkeleton({ section }) {
  const sectionData = sectionSkeletons[section];
  if (!sectionData) return null;

  return (
    <section className="panel admin-section" aria-busy="true" aria-labelledby="admin-section-skeleton-title">
      <div className="admin-section-heading">
        <div>
          <h2 id="admin-section-skeleton-title">{sectionData.title}</h2>
          <p>{sectionData.description}</p>
        </div>
        {sectionData.action && <span className="admin-skeleton admin-data-skeleton-button" aria-hidden="true" />}
      </div>
      {sectionData.kind === "rooms" ? (
        <div className="admin-room-grid" aria-hidden="true">
          {Array.from({ length: 3 }, (_, index) => (
            <article className="admin-room-card admin-room-skeleton" key={index}>
              <span className="admin-skeleton admin-room-skeleton-title" />
              <span className="admin-skeleton admin-room-skeleton-detail" />
              <span className="admin-skeleton admin-room-skeleton-detail" />
            </article>
          ))}
        </div>
      ) : (
        <div className="admin-table-wrap" aria-hidden="true">
          <table className="admin-table">
            <thead>
              <tr>{sectionData.headings.map((heading) => <th key={heading}>{heading}</th>)}</tr>
            </thead>
            <tbody>
              {Array.from({ length: 5 }, (_, rowIndex) => (
                <tr key={rowIndex}>
                  {sectionData.headings.map((heading, columnIndex) => (
                    <td key={heading}>
                      <span
                        className="admin-skeleton admin-data-skeleton-line"
                        style={{ width: `${58 + ((rowIndex + columnIndex) % 3) * 14}%` }}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <span className="admin-loading-status" role="status">Loading {sectionData.title}</span>
    </section>
  );
}

export default function AdminDashboard({ initialData, initialError = "", initialErrorStatus = 0 }) {
  const router = useRouter();
  const [section, setSection] = useState("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [data, setData] = useState(initialData ?? null);
  const [loadedSections, setLoadedSections] = useState(() => new Set(["overview", "periods"]));
  const [openRoomIds, setOpenRoomIds] = useState(() => new Set());
  const [selectedPeriodId, setSelectedPeriodId] = useState(initialData?.selectedPeriodId ?? "");
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(initialError);
  const [errorStatus, setErrorStatus] = useState(initialErrorStatus);
  const [notice, setNotice] = useState("");
  const [busyAction, setBusyAction] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const dashboardRequestSequence = useRef(0);
  const [studentEditor, setStudentEditor] = useState(null);
  const [periodEditor, setPeriodEditor] = useState(null);
  const [academicYearOptionEnd, setAcademicYearOptionEnd] = useState(2045);
  const [roomEditorOpen, setRoomEditorOpen] = useState(false);
  const [bedPriceEditor, setBedPriceEditor] = useState(null);
  const [roomFloorId, setRoomFloorId] = useState("");
  const [historyStudentId, setHistoryStudentId] = useState("");
  const [historyLoadingId, setHistoryLoadingId] = useState("");
  const [studentHistoryById, setStudentHistoryById] = useState({});
  const academicYearSessionNames = Array.from(
    { length: academicYearOptionEnd - 2026 + 1 },
    (_, index) => {
      const startYear = 2026 + index;
      return `${startYear}/${startYear + 1} Academic Year`;
    }
  );

  const rooms = Array.isArray(data?.rooms) ? data.rooms : [];
  const roomGroups = getRoomGroups(rooms);

  const loadDashboard = useCallback(async (
    periodId = selectedPeriodId,
    requestedSection = section,
    includeSummary = true
  ) => {
    const requestSequence = ++dashboardRequestSequence.current;
    setRefreshing(true);
    setError("");
    setErrorStatus(0);
    try {
      const params = new URLSearchParams({ section: requestedSection });
      if (periodId) params.set("periodId", periodId);
      if (includeSummary && requestedSection !== "overview") params.set("summary", "1");
      if (requestedSection === "bookings" && !loadedSections.has("student-directory")) {
        params.set("includeStudents", "1");
      }
      const query = `?${params.toString()}`;
      const response = await fetch(`/api/admin/overview${query}`, { cache: "default" });
      const result = await readJsonResponse(response, "Dashboard request");
      if (requestSequence !== dashboardRequestSequence.current) return;
      if (!response.ok) {
        setError(
          response.status >= 500
            ? "The dashboard is temporarily unavailable. Please try again shortly."
            : result.error || "Could not load the admin dashboard."
        );
        setErrorStatus(response.status);
        return;
      }
      if (requestedSection === "students" && !Array.isArray(result.residentStudents)) {
        throw new Error("The current residents response was invalid.");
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
        if (requestedSection === "bookings" && Array.isArray(result.students)) {
          nextSections.add("student-directory");
        }
        return nextSections;
      });
    } catch (loadError) {
      if (requestSequence !== dashboardRequestSequence.current) return;
      console.error("Could not load the admin dashboard:", loadError);
      setError("The dashboard is temporarily unavailable. Please try again shortly.");
    } finally {
      if (requestSequence === dashboardRequestSequence.current) setRefreshing(false);
    }
  }, [selectedPeriodId, section, loadedSections]);

  function selectSection(id) {
    setMobileMenuOpen(false);
    if (section === id) return;

    setSection(id);
    if (!loadedSections.has(id)) {
      loadDashboard(selectedPeriodId, id, false);
    }
  }

  function toggleRoom(roomId) {
    setOpenRoomIds((currentRoomIds) => {
      const nextRoomIds = new Set(currentRoomIds);
      if (nextRoomIds.has(roomId)) nextRoomIds.delete(roomId);
      else nextRoomIds.add(roomId);
      return nextRoomIds;
    });
  }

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
      const result = await readJsonResponse(response, "Admin action");
      if (!response.ok) {
        const actionError = new Error(result.error || "The admin action could not be completed.");
        actionError.status = response.status;
        throw actionError;
      }
      setNotice(result.message);
      setStudentHistoryById({});
      void loadDashboard(selectedPeriodId, section, true);
      return true;
    } catch (actionError) {
      setError(actionError.message);
      setErrorStatus(actionError.status ?? 503);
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

  async function submitPeriodEdit(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const success = await runAction(
      {
        ...Object.fromEntries(formData.entries()),
        action: "update-period",
        periodId: periodEditor.id,
      },
      "period-edit"
    );
    if (success) setPeriodEditor(null);
  }

  async function submitBedPrice(event, bedSpaceId) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const success = await runAction(
      {
        ...Object.fromEntries(formData.entries()),
        action: "update-bed-space-price",
        bedSpaceId,
      },
      bedSpaceId
    );
    if (success) setBedPriceEditor(null);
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
      const result = await readJsonResponse(response, "Room photo upload");
      if (!response.ok) throw new Error(result.error || "Could not upload the room photo.");
      form.reset();
      setNotice(result.message);
      void loadDashboard(selectedPeriodId, "rooms", true);
    } catch (uploadError) {
      setError(uploadError.message);
    } finally {
      setBusyAction("");
    }
  }

  async function deleteRoomImage(roomId, imageId) {
    const actionKey = `${roomId}:image`;
    setBusyAction(actionKey);
    setError("");
    setErrorStatus(0);
    setNotice("");
    try {
      const response = await fetch(`/api/admin/rooms/${encodeURIComponent(roomId)}/images`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageId }),
      });
      const result = await readJsonResponse(response, "Room photo removal");
      if (!response.ok) throw new Error(result.error || "Could not remove the room photo.");
      setNotice(result.message);
      void loadDashboard(selectedPeriodId, "rooms", true);
    } catch (deleteError) {
      setError(deleteError.message);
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
      const result = await readJsonResponse(response, "Student booking history");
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
    setMobileMenuOpen(false);
    setSigningOut(true);
    setError("");
    setErrorStatus(0);
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      const result = await readJsonResponse(response, "Sign out");
      if (!response.ok) throw new Error(result.error || "Could not sign out.");
      router.push("/login?next=%2Fdashboard");
    } catch (signOutError) {
      setError(signOutError.message);
      setSigningOut(false);
    }
  }

  const pageTitle = sections.find((item) => item.id === section)?.label ?? "Overview";
  const stats = data?.stats;

  return (
    <main className="dashboard-page admin-dashboard">
      <aside className="dashboard-sidebar admin-sidebar">
      <div className="brand">
          <span className="brand-mark"><Building2 size={20} /></span>
          <span className="brand-name">Tripple <span>Blessed Hostel</span></span>
      </div>
        <button
          className="admin-mobile-menu-toggle"
          type="button"
          onClick={() => setMobileMenuOpen((isOpen) => !isOpen)}
          aria-expanded={mobileMenuOpen}
          aria-controls="admin-dashboard-sections"
          aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
          title={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
        >
          {mobileMenuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
        </button>
        <nav
          className={`sidebar-nav${mobileMenuOpen ? " is-open" : ""}`}
          id="admin-dashboard-sections"
          aria-label="Admin dashboard sections"
        >
          <span className="admin-mobile-menu-label">Dashboard sections</span>
          {sections.map(({ id, label, icon: Icon }) => (
            <button
              className={section === id ? "active" : ""}
              type="button"
              key={id}
              aria-label={label}
              aria-current={section === id ? "page" : undefined}
              title={label}
              onClick={() => selectSection(id)}
            >
              <Icon size={18} /><span>{label}</span>
            </button>
          ))}
          <button
            className="admin-mobile-menu-sign-out"
            type="button"
            onClick={signOut}
            disabled={signingOut}
          >
            <LogOut size={18} aria-hidden="true" />
            <span>{signingOut ? "Signing out…" : "Sign out"}</span>
          </button>
        </nav>
        <button className="admin-sign-out" type="button" onClick={signOut} disabled={signingOut}>
          <LogOut size={18} aria-hidden="true" />
          <span>{signingOut ? "Signing out…" : "Sign out"}</span>
        </button>
      </aside>

      <section className="dashboard-main">
        <header className="dashboard-top">
          <div>
            <h1 className="admin-desktop-heading">
              {section === "overview" && data ? `Welcome, ${data.admin.firstName}` : pageTitle}
            </h1>
            <p className="admin-desktop-subtitle">
              {data ? `${data.organizationName} · Hostel administration${data.selectedPeriodName ? ` · ${data.selectedPeriodName}` : ""}` : "Hostel administration"}
            </p>
            <h1 className="admin-mobile-heading">{pageTitle}</h1>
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
          </div>
        </header>

        {error && (
          <div className={`admin-alert ${errorStatus === 401 || errorStatus === 403 ? "admin-alert-access" : ""}`} role="alert">
            <strong>
              {errorStatus === 401
                ? "Sign-in required"
                : errorStatus === 403
                  ? "Administrator access required"
                  : errorStatus >= 500
                    ? "Temporarily unavailable"
                    : "Dashboard unavailable"}
            </strong>
            <p>{error}</p>
            {(errorStatus === 401 || errorStatus === 403) && (
              <Link href={errorStatus === 403 ? "/admin" : "/login?next=%2Fdashboard"}>
                {errorStatus === 403 ? "Sign in with an administrator account" : "Go to sign in"}
              </Link>
            )}
          </div>
        )}
        {notice && (
          <p className="admin-notice" role="status">
            {notice}
          </p>
        )}

        {roomEditorOpen && (
          <div className="admin-modal-backdrop">
            <form className="admin-modal admin-modal-compact" role="dialog" aria-modal="true" aria-labelledby="room-modal-title" onSubmit={submitRoom}>
              <h2 id="room-modal-title">Add room</h2>
              <div className="admin-form-grid">
                <label className="admin-form-full">Room number<input name="number" maxLength={32} autoFocus required placeholder="e.g. 101" /></label>
                <label className="admin-form-full">Floor
                  <select name="floorId" value={roomFloorId} onChange={(event) => setRoomFloorId(event.target.value)} required>
                    {(data?.roomOptions?.floors ?? []).map((floor) => (
                      <option key={floor.id} value={floor.id}>
                        Accra · {floor.blockName} · {floor.number === 0 ? "Ground floor" : `Floor ${floor.number}`}
                      </option>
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
                <label>Bed spaces<input type="number" value={3} readOnly aria-readonly="true" /></label>
                <label>Price per bed (GH₵)<input name="priceGhs" type="number" min="0.01" max="21474836.47" step="0.01" required placeholder="e.g. 2800.00" /></label>
              </div>
              {!data?.roomOptions?.floors.length && <p className="admin-modal-error">Set up a hostel floor before adding a room.</p>}
              {!!data?.roomOptions?.floors.length && !data.roomOptions.categories.some((category) => category.hostelId === data.roomOptions.floors.find((floor) => floor.id === roomFloorId)?.hostelId) && (
                <p className="admin-modal-error">Create a room category for this hostel before adding a room.</p>
              )}
              {error && <p className="admin-modal-error" role="alert">{error}</p>}
              <div className="admin-modal-actions">
                <button className="btn btn-ghost" type="button" onClick={() => setRoomEditorOpen(false)}>Cancel</button>
                <button className="btn btn-primary" type="submit" aria-busy={busyAction === "room-form"} disabled={busyAction === "room-form" || !data?.roomOptions?.floors.length || !data.roomOptions.categories.some((category) => category.hostelId === data.roomOptions.floors.find((floor) => floor.id === roomFloorId)?.hostelId)}>
                  {busyAction === "room-form" ? "Creating…" : "Create room"}
                </button>
              </div>
            </form>
          </div>
        )}

        {periodEditor && (
          <div className="admin-modal-backdrop">
            <form
              className="admin-modal admin-modal-compact"
              role="dialog"
              aria-modal="true"
              aria-labelledby="period-modal-title"
              onSubmit={submitPeriodEdit}
            >
              <h2 id="period-modal-title">Edit accommodation session</h2>
              <p className="admin-modal-description">
                Changes apply to the student booking page. Existing bookings remain attached to this session.
              </p>
              <div className="admin-form-grid">
                <label className="admin-form-full">
                  Session name
                  <select
                    name="name"
                    autoFocus
                    required
                    value={periodEditor.name}
                    onChange={(event) => {
                      const name = event.target.value;
                      if (name === "__load_more_academic_years__") {
                        setAcademicYearOptionEnd((endYear) => endYear + 20);
                        return;
                      }
                      setPeriodEditor((current) => current && { ...current, name });
                    }}
                  >
                    {!academicYearSessionNames.includes(periodEditor.name) && (
                      <option value={periodEditor.name}>{periodEditor.name}</option>
                    )}
                    {academicYearSessionNames.map((name) => (
                      <option key={name} value={name}>{name}</option>
                    ))}
                    <option value="__load_more_academic_years__">Load 20 more academic years…</option>
                  </select>
                </label>
                <label>
                  Starts
                  <input name="startsAt" type="date" required defaultValue={periodEditor.startsAt} />
                </label>
                <label>
                  Ends
                  <input name="endsAt" type="date" required defaultValue={periodEditor.endsAt} />
                </label>
              </div>
              {error && <p className="admin-modal-error" role="alert">{error}</p>}
              <div className="admin-modal-actions">
                <button
                  className="btn btn-ghost"
                  type="button"
                  disabled={busyAction === "period-edit"}
                  onClick={() => setPeriodEditor(null)}
                >
                  Cancel
                </button>
                <button className="btn btn-primary" type="submit" aria-busy={busyAction === "period-edit"} disabled={busyAction === "period-edit"}>
                  {busyAction === "period-edit" ? "Saving…" : "Save session"}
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
                <button className="btn btn-primary" type="submit" aria-busy={busyAction === "student-form"} disabled={busyAction === "student-form"}>{busyAction === "student-form" ? "Saving…" : "Save student"}</button>
              </div>
            </form>
          </div>
        )}

        {data && !loadedSections.has(section) ? (
          refreshing ? <AdminSectionSkeleton section={section} /> : (
            <section className="panel admin-section">
              <EmptyState>{pageTitle} data is not available.</EmptyState>
            </section>
          )
        ) : data ? (
          <>
            {section === "overview" && (
              <>
                <div className="metric-grid admin-metrics">
                  <article className="metric-card"><span>Payments received</span><strong>{money(stats.paidAmountMinor)}</strong><small>{stats.paidPaymentCount} received · {stats.openPaymentCount} open records</small></article>
                  <article className="metric-card"><span>Rooms</span><strong>{stats.rooms}</strong><small>{stats.capacity} total bed spaces</small></article>
                  <article className="metric-card"><span>Available spaces</span><strong>{stats.availableSpaces}</strong><small>{stats.reservedSpaces} reserved · {stats.paidSpaces} paid</small></article>
                  <article className="metric-card"><span>Students in period</span><strong>{stats.students}</strong><small>With a booking for {data.selectedPeriodName || "all periods"}</small></article>
                  <article className="metric-card"><span>Active bookings</span><strong>{stats.activeBookings}</strong><small>Reserved</small></article>
                  <article className="metric-card"><span>Open maintenance</span><strong>{stats.openMaintenance}</strong><small>Requests needing attention</small></article>
                </div>
              </>
            )}

            {section === "rooms" && (
              <section className="panel admin-section">
                <div className="admin-section-heading">
                  <div><h2>Rooms and bed spaces</h2><p>Each room has three bed spaces. Manage availability and maintenance holds.</p></div>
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
                  <div className="admin-room-block-list">
                    {roomGroups.map((block, blockIndex) => (
                      <section
                        className="admin-room-block"
                        key={block.name}
                        aria-labelledby={`admin-room-block-${blockIndex}`}
                      >
                        <header className="admin-room-block-heading">
                          <div>
                            <span>Accommodation block</span>
                            <h3 id={`admin-room-block-${blockIndex}`}>{block.name}</h3>
                          </div>
                          <strong>{block.floors.reduce((total, floor) => total + floor.rooms.length, 0)} rooms</strong>
                        </header>
                        {block.floors.map((floor, floorIndex) => (
                          <section
                            className="admin-room-floor"
                            key={floor.number}
                            aria-labelledby={`admin-room-floor-${blockIndex}-${floorIndex}`}
                          >
                            <header className="admin-room-floor-heading">
                              <h4 id={`admin-room-floor-${blockIndex}-${floorIndex}`}>
                                {getFloorLabel(floor.number)}
                              </h4>
                              <span>{floor.rooms.length} rooms · {floor.rooms.length * 3} bed spaces</span>
                            </header>
                            <div className="admin-room-grid">
                              {floor.rooms.map((room) => {
                      const roomIsOpen = openRoomIds.has(room.id);
                      const roomContentId = `admin-room-${room.id}-content`;
                      return (
                      <article
                        className={`admin-room-card${roomIsOpen ? " admin-room-card-open" : ""}`}
                        key={room.id}
                      >
                        <button
                          className="admin-room-card-summary"
                          type="button"
                          aria-expanded={roomIsOpen}
                          aria-controls={roomContentId}
                          onClick={() => toggleRoom(room.id)}
                        >
                          <div>
                            <h3>Room {room.number}</h3>
                          <span>{room.category.name} · {room.capacity} bed spaces</span>
                          </div>
                        </button>
                        <div id={roomContentId} className="admin-room-card-content" hidden={!roomIsOpen}>
                          <div className="admin-room-card-heading">
                            <span>Room details · 3 bed spaces</span>
                          </div>
                          <div className="admin-room-photos">
                            <div className="admin-room-photos-heading">
                              <strong>Room photos</strong>
                              <span>{room.images.length} / 10</span>
                            </div>
                            {room.images.length ? (
                              <div className="admin-room-image-grid">
                                {room.images.map((image, index) => (
                                  <div className="admin-room-image-item" key={image.id}>
                                    <Image
                                      src={image.url}
                                      alt={`Room ${room.number}, photo ${index + 1}`}
                                      width={180}
                                      height={120}
                                      sizes="(max-width: 620px) 40vw, 180px"
                                    />
                                    <button
                                      className="admin-room-image-delete"
                                      type="button"
                                      title="Remove photo"
                                      aria-label={`Remove photo ${index + 1} from room ${room.number}`}
                                      aria-busy={busyAction === `${room.id}:image`}
                                      disabled={busyAction === `${room.id}:image`}
                                      onClick={() => deleteRoomImage(room.id, image.id)}
                                    >
                                      <Trash2 size={16} aria-hidden="true" />
                                    </button>
                                  </div>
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
                                  className="btn btn-primary admin-room-upload-button"
                                  type="submit"
                                  aria-busy={busyAction === `${room.id}:image`}
                                  disabled={busyAction === `${room.id}:image`}
                                >
                                  <Upload size={15} aria-hidden="true" />
                                  <span>{busyAction === `${room.id}:image` ? "Uploading…" : "Upload"}</span>
                                </button>
                                <small>JPEG, PNG, or WebP · up to 4 MB</small>
                              </form>
                            ) : <p className="admin-room-photo-empty">Photo limit reached for this room.</p>}
                          </div>
                          {room.bedSpaces.length ? room.bedSpaces.map((bed) => {
                            const editable = ["AVAILABLE", "MAINTENANCE", "BLOCKED", "RESERVED"].includes(bed.status);
                            return (
                              <div className="admin-bed-row" key={bed.id}>
                                <div className="admin-bed-info">
                                  <span>Bed {bed.code}</span>
                                  <strong>{money(bed.pricePaisa)}</strong>
                                  {editable && bedPriceEditor?.bedSpaceId !== bed.id && (
                                    <button
                                      className="admin-link-button"
                                      type="button"
                                      disabled={busyAction === bed.id}
                                      onClick={() => setBedPriceEditor({
                                        bedSpaceId: bed.id,
                                        priceGhs: (bed.pricePaisa / 100).toFixed(2),
                                      })}
                                    >
                                      Edit price
                                    </button>
                                  )}
                                </div>
                                {bedPriceEditor?.bedSpaceId === bed.id && (
                                  <form className="admin-bed-price-form" onSubmit={(event) => submitBedPrice(event, bed.id)}>
                                    <label>
                                      <span>Price per bed (GHS)</span>
                                      <input
                                        aria-label={`Price for room ${room.number}, bed ${bed.code}`}
                                        name="priceGhs"
                                        type="number"
                                        min="0.01"
                                        max="21474836.47"
                                        step="0.01"
                                        value={bedPriceEditor.priceGhs}
                                        required
                                        disabled={busyAction === bed.id}
                                        onChange={(event) => {
                                          const priceGhs = event.target.value;
                                          setBedPriceEditor((currentEditor) => (
                                            currentEditor?.bedSpaceId === bed.id
                                              ? { ...currentEditor, priceGhs }
                                              : currentEditor
                                          ));
                                        }}
                                      />
                                    </label>
                                    <button className="btn btn-primary" type="submit" aria-busy={busyAction === bed.id} disabled={busyAction === bed.id}>
                                      {busyAction === bed.id ? "Saving…" : "Save price"}
                                    </button>
                                    <button
                                      className="admin-link-button"
                                      type="button"
                                      disabled={busyAction === bed.id}
                                      onClick={() => setBedPriceEditor(null)}
                                    >
                                      Cancel
                                    </button>
                                  </form>
                                )}
                                <div className="admin-bed-controls">
                                  {editable ? (
                                    <select
                                      aria-label={`Set status for room ${room.number}, bed ${bed.code}`}
                                      value={bed.status}
                                      disabled={busyAction === bed.id || bedPriceEditor?.bedSpaceId === bed.id}
                                      onChange={(event) => runAction({
                                        action: "bed-space-status",
                                        bedSpaceId: bed.id,
                                        status: event.target.value,
                                      }, bed.id)}
                                    >
                                      {bed.status === "RESERVED" && <option value="RESERVED" disabled>Reserved</option>}
                                      <option value="AVAILABLE">Available</option>
                                      <option value="MAINTENANCE">Maintenance</option>
                                      <option value="BLOCKED">Blocked</option>
                                    </select>
                                  ) : <Status value={bed.status} />}
                                </div>
                              </div>
                            );
                          }) : <EmptyState>No bed spaces configured for this room.</EmptyState>}
                        </div>
                      </article>
                      );
                              })}
                            </div>
                          </section>
                    ))}
                      </section>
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
                                aria-busy={busyAction === student.id}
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
                ) : <EmptyState>No student have an active hostel allocation.</EmptyState>}
              </section>
            )}

            {section === "bookings" && (
              <section className="panel admin-section">
                <div className="admin-section-heading">
                  <div><h2>Bookings and reservations</h2><p>View active reservations, payment holds, and confirmed bookings.</p></div>
                </div>
                {data.bookings.length ? (
                  <DataTable headings={["Reference", "Student", "Room", "Period", "Amount", "Status"]}>
                    {data.bookings.map((booking) => (
                      <tr key={booking.id}>
                        <td>{booking.reference}</td>
                        <td>{booking.student.firstName} {booking.student.lastName}</td>
                        <td>Room {booking.bedSpace.room.number} · Bed {booking.bedSpace.code}</td>
                        <td>{booking.period.name}</td>
                        <td>{money(booking.amountMinor)}</td>
                        <td>
                          <Status value={booking.status} />
                          {["PENDING", "RESERVED"].includes(booking.status) && booking.expiresAt && (
                            <small className="admin-table-detail">
                              {booking.status === "PENDING" ? "Checkout hold" : "Reservation"} · {reservationExpiry(booking.expiresAt)}
                            </small>
                          )}
                        </td>
                      </tr>
                    ))}
                  </DataTable>
                ) : <EmptyState>No active booked rooms.</EmptyState>}
              </section>
            )}

            {section === "payments" && (
              <section className="panel admin-section">
                <div className="admin-section-heading"><h2>Payment records</h2></div>
                {data.payments.length ? (
                  <DataTable headings={["Payment reference", "Student", "Room", "Amount", "Status", "Date & time"]}>
                    {data.payments.map((payment) => (
                      <tr key={payment.id}>
                        <td>{payment.reference}</td>
                        <td>{payment.customerName || `${payment.booking.student.firstName} ${payment.booking.student.lastName}`}</td>
                        <td>Room {payment.booking.bedSpace.room.number}</td>
                        <td>{money(payment.amountMinor)}</td>
                        <td><Status value={payment.status} /></td>
                        <td>{dateTime(payment.createdAt)}</td>
                      </tr>
                    ))}
                  </DataTable>
                ) : <EmptyState>No payment records yet.</EmptyState>}
              </section>
            )}

            {section === "maintenance" && (
              <section className="panel admin-section">
                <div className="admin-section-heading"><h2>Maintenance requests</h2><p>Track repair requests through to resolution.</p></div>
                {data.maintenanceRequests.length ? (
                  <DataTable headings={["Request", "Submitted by", "Room", "Status", "Update status"]}>
                    {data.maintenanceRequests.map((request) => (
                      <tr key={request.id}>
                        <td><strong>{request.title}</strong><small className="admin-table-detail">{request.description}</small></td>
                        <td>
                          {request.student
                            ? `${request.student.firstName} ${request.student.lastName}`
                            : request.requesterName || "Public request"}
                        </td>
                        <td>{request.room?.number ? `Room ${request.room.number}` : "Not specified"}</td>
                        <td><Status value={request.status} /></td>
                        <td>
                          <select
                            aria-label={`Update status for ${request.title}`}
                            value={maintenanceStatuses.includes(request.status) ? request.status : ""}
                            disabled={busyAction === request.id}
                            onChange={(event) => runAction({
                              action: "maintenance-status",
                              requestId: request.id,
                              status: event.target.value,
                            }, request.id)}
                          >
                            <option value="" disabled>Choose status</option>
                            {maintenanceStatuses.map((status) => (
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
              <section className="panel admin-section admin-period-section">
                <div className="admin-section-heading">
                  <div><h2>Accommodation periods</h2><p>Only one period can be active at a time.</p></div>
                </div>
                {data.periods.length ? (
                  <DataTable headings={["Session", "Starts", "Ends", "Status", "Actions"]}>
                    {data.periods.map((period) => (
                      <tr key={period.id}>
                        <td>{period.name}</td>
                        <td>{date(period.startsAt)}</td>
                        <td>{date(period.endsAt)}</td>
                        <td><Status value={period.status} /></td>
                        <td>
                          <div className="admin-period-actions">
                            <button
                              className="admin-period-action admin-period-action-edit"
                              type="button"
                              disabled={busyAction === period.id || busyAction === "period-edit"}
                              onClick={() => setPeriodEditor({
                                id: period.id,
                                name: period.name,
                                startsAt: dateInputValue(period.startsAt),
                                endsAt: dateInputValue(period.endsAt),
                              })}
                            >
                              Edit
                            </button>
                            {period.status === "ACTIVE" ? (
                              <button
                                className="admin-period-action admin-period-action-deactivate"
                                type="button"
                                aria-busy={busyAction === period.id}
                                disabled={busyAction === period.id || busyAction === "period-edit"}
                                onClick={() => runAction({ action: "period-status", periodId: period.id, status: "INACTIVE" }, period.id)}
                              >
                                  {busyAction === period.id ? "Updating…" : "Deactivate"}
                              </button>
                            ) : (
                              <button
                                className="admin-period-action admin-period-action-activate"
                                type="button"
                                aria-busy={busyAction === period.id}
                                disabled={busyAction === period.id || busyAction === "period-edit"}
                                onClick={() => runAction({ action: "period-status", periodId: period.id, status: "ACTIVE" }, period.id)}
                              >
                                  {busyAction === period.id ? "Updating…" : "Activate"}
                              </button>
                            )}
                          </div>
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
