"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Building2, Eye, EyeOff, IdCard, LockKeyhole, Mail, UserRound } from "lucide-react";

export default function RegisterPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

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
      <section className="login-page signin-page">
        <form className="login-card signin-card signup-card" onSubmit={submit}>
          <div className="login-brand-mark" aria-hidden="true"><Building2 size={34} /></div>
          <h1>Create your account</h1>
          <p className="login-subtitle">Get started with HostelSync</p>
          <div className="login-input-wrap">
            <UserRound className="login-input-icon" size={21} aria-hidden="true" />
            <input name="fullName" autoComplete="name" maxLength={161} required aria-label="Full name" placeholder="Full name" />
          </div>
          <div className="login-input-wrap">
            <IdCard className="login-input-icon" size={21} aria-hidden="true" />
            <input name="studentNumber" maxLength={80} required aria-label="Student ID" placeholder="Student ID" />
          </div>
          <div className="login-input-wrap">
            <Mail className="login-input-icon" size={21} aria-hidden="true" />
            <input name="email" type="email" autoComplete="email" maxLength={254} required aria-label="Email address" placeholder="Email address" />
          </div>
          <div className="login-input-wrap password-field">
            <LockKeyhole className="login-input-icon" size={21} aria-hidden="true" />
            <input
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              required
              aria-label="Password"
              placeholder="Create a password"
            />
            <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((shown) => !shown)}>
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          <p className="registration-note">Your student ID is collected for accommodation records and is not institution-verified yet.</p>
          {error && <p className="form-message" role="alert">{error}</p>}
          <button type="submit" className="btn btn-primary login-submit" disabled={loading}>
            <span>{loading ? "Creating account…" : "Create account"}</span>
            <span className="login-submit-arrow"><ArrowRight size={21} /></span>
          </button>
          <p>Already registered? <Link href="/login">Sign in</Link></p>
        </form>
      </section>
    </main>
  );
}
