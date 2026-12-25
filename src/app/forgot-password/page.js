"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Building2, KeyRound, LockKeyhole, Mail } from "lucide-react";

export default function ForgotPasswordPage() {
  const [step, setStep] = useState("email");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(0);

  useEffect(() => {
    if (resendSeconds <= 0) return undefined;
    const timer = setTimeout(() => setResendSeconds((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendSeconds]);

  async function sendCode(address) {
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: address }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not request a reset code.");

      setEmail(address);
      setMessage(result.message);
      setStep("code");
      setResendSeconds(60);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  async function requestCode(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    await sendCode(String(formData.get("email") || "").trim());
  }

  async function resetPassword(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const formData = new FormData(event.currentTarget);
      const password = String(formData.get("password") || "");
      const confirmPassword = String(formData.get("confirmPassword") || "");
      if (password !== confirmPassword) {
        throw new Error("The passwords do not match.");
      }

      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          code: formData.get("code"),
          password,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not reset your password.");
      setMessage(result.message);
      setStep("complete");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main>
      <section className="login-page signin-page">
        <div className="login-card signin-card forgot-card">
          <div className="login-brand-mark" aria-hidden="true">
            <Building2 size={34} />
          </div>
          {step === "complete" ? (
            <>
              <h1>Password updated</h1>
              <p className="login-subtitle">{message}</p>
              <Link href="/login" className="btn btn-primary login-submit forgot-action">
                <span>Back to sign in</span>
                <span className="login-submit-arrow"><ArrowRight size={21} /></span>
              </Link>
            </>
          ) : (
            <>
              <h1>Forgot Password?</h1>
              <p className="login-subtitle">
                {step === "email"
                  ? "We’ll email you a secure reset code"
                  : `Enter the code sent to ${email}`}
              </p>
              {step === "email" ? (
                <form onSubmit={requestCode}>
                  <div className="login-input-wrap">
                    <Mail className="login-input-icon" size={21} aria-hidden="true" />
                    <input
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      maxLength={254}
                      placeholder="Email address"
                      aria-label="Email address"
                    />
                  </div>
                  {error && <p className="form-message" role="alert">{error}</p>}
                  <button type="submit" className="btn btn-primary login-submit" disabled={loading} aria-busy={loading}>
                    <span>{loading ? "Sending code…" : "Send reset code"}</span>
                    <span className="login-submit-arrow"><ArrowRight size={21} /></span>
                  </button>
                </form>
              ) : (
                <form onSubmit={resetPassword}>
                  <div className="login-input-wrap">
                    <KeyRound className="login-input-icon" size={21} aria-hidden="true" />
                    <input
                      name="code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      required
                      placeholder="6-digit reset code"
                      aria-label="6-digit reset code"
                    />
                  </div>
                  <div className="login-input-wrap">
                    <LockKeyhole className="login-input-icon" size={21} aria-hidden="true" />
                    <input
                      name="password"
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      maxLength={128}
                      required
                      placeholder="New password"
                      aria-label="New password"
                    />
                  </div>
                  <div className="login-input-wrap">
                    <LockKeyhole className="login-input-icon" size={21} aria-hidden="true" />
                    <input
                      name="confirmPassword"
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      maxLength={128}
                      required
                      placeholder="Confirm new password"
                      aria-label="Confirm new password"
                    />
                  </div>
                  {message && <p className="forgot-notice" role="status">{message}</p>}
                  {error && <p className="form-message" role="alert">{error}</p>}
                  <button type="submit" className="btn btn-primary login-submit" disabled={loading} aria-busy={loading}>
                    <span>{loading ? "Updating password…" : "Reset password"}</span>
                    <span className="login-submit-arrow"><ArrowRight size={21} /></span>
                  </button>
                  <div className="forgot-links">
                    <button type="button" onClick={() => { setStep("email"); setError(""); setMessage(""); }}>
                      <ArrowLeft size={14} /> Change email
                    </button>
                    <button type="button" onClick={() => sendCode(email)} disabled={loading || resendSeconds > 0} aria-busy={loading}>
                      {resendSeconds > 0 ? `Resend in ${resendSeconds}s` : "Resend code"}
                    </button>
                  </div>
                </form>
              )}
              <p className="forgot-back-link">
                <Link href="/login"><ArrowLeft size={14} /> Back to sign in</Link>
              </p>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
