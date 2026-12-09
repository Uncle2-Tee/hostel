"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function RegisterPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const form = new FormData(event.currentTarget);
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: form.get("fullName"),
          email: form.get("email"),
          studentNumber: form.get("studentNumber"),
          password: form.get("password"),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not create your account.");
      const next = new URLSearchParams(window.location.search).get("next");
      router.push(next?.startsWith("/") && !next.startsWith("//") ? next : "/rooms");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main>
      <section className="login-page">
        <form className="login-card register-card" onSubmit={submit}>
          <span className="section-kicker">Student registration</span>
          <h1 className="register-title">Create your account</h1>
          <label>Full name<input name="fullName" autoComplete="name" maxLength={161} required placeholder="e.g. Ama K. Mensah" /></label>
          <label>Student ID<input name="studentNumber" maxLength={80} required placeholder="e.g. UCC2024/00123" /></label>
          <label>Email address<input name="email" type="email" autoComplete="email" maxLength={254} required placeholder="e.g. ama.mensah@example.com" /></label>
          <label>Password<input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required placeholder="At least 8 characters" /></label>
          <p className="registration-note">Your student ID is collected for accommodation records and is not institution-verified yet.</p>
          {error && <p className="form-message" role="alert">{error}</p>}
          <button type="submit" className="btn btn-primary" disabled={loading}>{loading ? "Creating account…" : "Create account"}</button>
          <p>Already registered? <Link href="/login">Sign in</Link></p>
        </form>
      </section>
    </main>
  );
}
