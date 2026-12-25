"use client";

import { useEffect, useState } from "react";

const requestSessionStorageKey = "hostelsync-maintenance-request-ids";
const maxSessionRequests = 20;

function readSessionRequestIds() {
  try {
    const storedIds = JSON.parse(window.sessionStorage.getItem(requestSessionStorageKey) ?? "[]");
    if (!Array.isArray(storedIds)) return [];
    return storedIds
      .filter((id) => typeof id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(id))
      .slice(0, maxSessionRequests);
  } catch (error) {
    console.warn("Could not read maintenance request session:", error);
    return [];
  }
}

function formatStatus(status) {
  return status.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function StudentMaintenance() {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [rooms, setRooms] = useState([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [requestIds, setRequestIds] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loadingStatuses, setLoadingStatuses] = useState(true);
  const [statusError, setStatusError] = useState("");
  const [publicInitialsConsent, setPublicInitialsConsent] = useState(false);
  const [consentSettingsAvailable, setConsentSettingsAvailable] = useState(false);
  const [consentSettingsLoaded, setConsentSettingsLoaded] = useState(false);
  const [savingConsent, setSavingConsent] = useState(false);
  const [consentSettingsError, setConsentSettingsError] = useState("");
  const [consentNotice, setConsentNotice] = useState("");

  useEffect(() => {
    let active = true;

    fetch("/api/student/homepage-initials", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401 || response.status === 403) return null;
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || "Could not load your privacy setting.");
        }
        if (typeof result.publicInitialsConsent !== "boolean") {
          throw new Error("The privacy setting response was invalid.");
        }
        return result;
      })
      .then((result) => {
        if (!active) return;
        if (result) {
          setPublicInitialsConsent(result.publicInitialsConsent);
          setConsentSettingsAvailable(true);
        }
        setConsentSettingsLoaded(true);
      })
      .catch((loadError) => {
        if (active) {
          setConsentSettingsAvailable(true);
          setConsentSettingsError(loadError.message || "Could not load your privacy setting.");
          setConsentSettingsLoaded(true);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  async function updatePublicInitialsConsent(nextConsent) {
    setSavingConsent(true);
    setConsentSettingsError("");
    setConsentNotice("");
    try {
      const response = await fetch("/api/student/homepage-initials", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ publicInitialsConsent: nextConsent }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Could not update your privacy setting.");
      }
      setPublicInitialsConsent(result.publicInitialsConsent);
      setConsentNotice("Your homepage privacy preference has been saved.");
    } catch (updateError) {
      setConsentSettingsError(updateError.message || "Could not update your privacy setting.");
    } finally {
      setSavingConsent(false);
    }
  }

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setRequestIds(readSessionRequestIds());
      setLoadingStatuses(false);
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  useEffect(() => {
    let active = true;

    fetch("/api/rooms", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not load rooms.");
        if (active) setRooms(result.rooms ?? []);
      })
      .catch((loadError) => {
        if (active) setError(loadError.message || "Could not load rooms.");
      })
      .finally(() => {
        if (active) setLoadingRooms(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    let requestInFlight = false;

    async function refreshStatuses() {
      if (!requestIds.length) return;
      if (requestInFlight) return;

      requestInFlight = true;
      try {
        const response = await fetch("/api/student/maintenance/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ requestIds }),
          cache: "no-store",
        });
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || "Could not refresh request statuses.");
        }
        if (!Array.isArray(result.requests)) {
          throw new Error("The request status response was invalid.");
        }
        if (active) {
          setRequests(result.requests);
          setStatusError("");
        }
      } catch (statusLoadError) {
        if (active) {
          setStatusError(statusLoadError.message || "Could not refresh request statuses.");
        }
      } finally {
        requestInFlight = false;
        if (active) setLoadingStatuses(false);
      }
    }

    function refreshWhenVisible() {
      if (document.visibilityState === "visible") void refreshStatuses();
    }

    void refreshStatuses();
    const intervalId = window.setInterval(refreshWhenVisible, 10000);
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [requestIds]);

  async function submitRequest(event) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");
    const form = event.currentTarget;
    const formData = new FormData(form);
    const requesterName = formData.get("requesterName");
    const description = formData.get("description");
    const roomId = formData.get("roomId");

    try {
      const response = await fetch("/api/student/maintenance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ public: true, requesterName, roomId, description }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not send your maintenance request.");
      const requestId = result.maintenanceRequest?.id;
      if (typeof requestId === "string") {
        const nextIds = [
          requestId,
          ...requestIds.filter((currentId) => currentId !== requestId),
        ].slice(0, maxSessionRequests);
        try {
          window.sessionStorage.setItem(requestSessionStorageKey, JSON.stringify(nextIds));
        } catch (storageError) {
          console.warn("Could not save maintenance request session:", storageError);
        }
        setRequestIds(nextIds);
        setRequests((currentRequests) => [
          result.maintenanceRequest,
          ...currentRequests.filter((currentRequest) => currentRequest.id !== requestId),
        ]);
      }
      form.reset();
      setNotice("Your maintenance problem has been sent to the hostel team.");
    } catch (submitError) {
      setError(submitError.message || "Could not send your maintenance request.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="student-maintenance-layout">
      <section className="student-maintenance-card">
        <h2>Submit a request</h2>
        <p>Describe the problem below.</p>
        {error && <p className="student-form-message" role="alert">{error}</p>}
        {notice && <p className="student-form-notice" role="status">{notice}</p>}
        <form className="student-maintenance-form" onSubmit={submitRequest}>
          <label>
            Your full name
            <input
              name="requesterName"
              type="text"
              autoComplete="name"
              minLength={2}
              maxLength={161}
              required
              placeholder="Enter your full name"
            />
          </label>
          <label>
            Room
            <select name="roomId" required defaultValue="" disabled={loadingRooms}>
              <option value="" disabled>
                {loadingRooms ? "Loading rooms…" : "Select your room"}
              </option>
              {rooms.map((room) => (
                <option key={room.id} value={room.id}>
                  Room {room.roomNumber}
                </option>
              ))}
            </select>
          </label>
          <label>
            What is the problem?
            <textarea
              name="description"
              minLength={10}
              maxLength={2000}
              required
              rows={8}
              placeholder="Describe the maintenance problem..."
            />
          </label>
          <button className="btn btn-primary" type="submit" disabled={submitting} aria-busy={submitting}>
            {submitting ? "Sending…" : "Send"}
          </button>
        </form>
      </section>
      <section className="student-maintenance-card" aria-labelledby="student-request-status-title">
        <h2 id="student-request-status-title">Your request status</h2>
        <p>Status refreshes every 10 seconds and when you return to this page.</p>
        {statusError && <p className="student-form-message" role="alert">{statusError}</p>}
        {requests.length ? (
          <ul className="student-maintenance-status-list">
            {requests.map((request) => (
              <li className="student-maintenance-status-item" key={request.id}>
                <div className="student-maintenance-status-detail">
                  <strong>{request.title}</strong>
                  <small>{new Date(request.createdAt).toLocaleString()}</small>
                </div>
                <span className={`student-maintenance-status-badge status-${request.status.toLowerCase()}`}>
                  {formatStatus(request.status)}
                </span>
              </li>
            ))}
          </ul>
        ) : loadingStatuses ? (
          <p role="status">Loading request statuses…</p>
        ) : (
          <p>Requests submitted in this browser session will appear here.</p>
        )}
      </section>
      {consentSettingsLoaded && consentSettingsAvailable && (
        <section className="student-maintenance-card student-consent-card" aria-labelledby="student-homepage-consent-title">
          <h2 id="student-homepage-consent-title">Homepage initials</h2>
          <p>
            If you opt in, your initials may appear on the public homepage while you have
            a paid, active accommodation. Your name is never shown, and you can change
            this preference at any time.
          </p>
          {consentSettingsError && <p className="student-form-message" role="alert">{consentSettingsError}</p>}
          {consentNotice && <p className="student-form-notice" role="status">{consentNotice}</p>}
          <label className="student-consent-toggle">
            <input
              type="checkbox"
              checked={publicInitialsConsent}
              disabled={savingConsent || Boolean(consentSettingsError)}
              onChange={(event) => updatePublicInitialsConsent(event.target.checked)}
            />
            <span>Allow my initials to appear</span>
          </label>
        </section>
      )}
    </div>
  );
}
