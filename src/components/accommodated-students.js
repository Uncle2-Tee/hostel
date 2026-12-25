"use client";

import { useEffect, useState } from "react";

export default function AccommodatedStudents() {
  const [summary, setSummary] = useState(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;

    fetch("/api/homepage/accommodated-students", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || "Could not load accommodation details.");
        }
        if (
          !Number.isInteger(result.studentCount) ||
          !Array.isArray(result.initials) ||
          !result.initials.every((initials) => typeof initials === "string")
        ) {
          throw new Error("The accommodation summary was invalid.");
        }
        if (active) setSummary(result);
      })
      .catch((error) => {
        if (active) {
          setUnavailable(true);
          console.error("Could not load accommodated student summary:", error);
        }
      });

    return () => {
      active = false;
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
