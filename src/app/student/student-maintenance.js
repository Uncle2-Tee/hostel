"use client";

import { useEffect, useState } from "react";

export default function StudentMaintenance() {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [rooms, setRooms] = useState([]);
  const [loadingRooms, setLoadingRooms] = useState(true);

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

  async function submitRequest(event) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");
    const form = event.currentTarget;
    const formData = new FormData(form);
    const description = formData.get("description");
    const roomId = formData.get("roomId");

    try {
      const response = await fetch("/api/student/maintenance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ public: true, roomId, description }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not send your maintenance request.");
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
        <p>Describe the problem below. You can send it without signing in.</p>
        {error && <p className="student-form-message" role="alert">{error}</p>}
        {notice && <p className="student-form-notice" role="status">{notice}</p>}
        <form className="student-maintenance-form" onSubmit={submitRequest}>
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
          <button className="btn btn-primary" type="submit" disabled={submitting}>
            {submitting ? "Sending…" : "Send"}
          </button>
        </form>
      </section>
    </div>
  );
}
