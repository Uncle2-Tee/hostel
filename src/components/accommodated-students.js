"use client";

import { useEffect, useState } from "react";

const RETRY_DELAYS_MS = [1000, 3000, 8000];

export default function AccommodatedStudents() {
  const [summary, setSummary] = useState(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function loadSummary() {
      for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
        if (!active) return;

        try {
          const response = await fetch("/api/homepage/accommodated-students", {
            cache: "no-store",
            signal: controller.signal,
          });
          const result = await response.json();
          if (!response.ok) {
            const error = new Error(result.error || "Could not load accommodation details.");
            error.retryable = response.status >= 500;
            throw error;
          }
          if (
            !Number.isInteger(result.studentCount) ||
            !Array.isArray(result.initials) ||
            !result.initials.every((initials) => typeof initials === "string")
          ) {
            const error = new Error("The accommodation summary was invalid.");
            error.retryable = false;
            throw error;
          }
          if (active) {
            setSummary(result);
            setUnavailable(false);
          }
          return;
        } catch (error) {
          if (!active) return;
          if (error.retryable === false || attempt === RETRY_DELAYS_MS.length) {
            setUnavailable(true);
            console.error("Could not load accommodated student summary:", error);
            return;
          }

          await new Promise((resolve) => window.setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
        }
      }
    }

    void loadSummary();

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const studentLabel =
    summary?.studentCount === 1
      ? "1 student currently accommodated"
      : summary
        ? `${summary.studentCount} students currently accommodated`
        : unavailable
          ? "Accommodation details are temporarily unavailable"
          : "Students currently accommodated";

  return (
    <div className="hero-trust" aria-live="polite">
      {summary?.initials.length > 0 && (
        <div className="avatar-stack" aria-label="Students who chose to show their initials">
          {summary.initials.map((initials, index) => (
            <span key={`${initials}-${index}`}>{initials}</span>
          ))}
        </div>
      )}
      <div>
        <p>{studentLabel}</p>
      </div>
    </div>
  );
}
