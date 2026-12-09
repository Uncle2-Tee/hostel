"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";

export default function LoginPage() {
  return (
    <Suspense fallback={<main><section className="login-page"><div className="login-card">Loading sign-in…</div></section></main>}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next");
  const isAdminLogin = nextPath === "/dashboard";
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const form = new FormData(event.currentTarget);
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: form.get("identifier"),
          password: form.get("password"),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not sign in.");

      router.push(
        nextPath?.startsWith("/") && !nextPath.startsWith("//")
          ? nextPath
          : result.isAdmin
            ? "/dashboard"
            : "/rooms"
      );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main>
      <section className="login-page">
        <form className="login-card" onSubmit={submit}>
          <span className="section-kicker">Welcome back</span>
          <h1>{isAdminLogin ? "Administrator sign in" : "Sign in to HostelSync"}</h1>
          <label>{isAdminLogin ? "Admin username" : "Email address or admin username"}<input name="identifier" type="text" autoComplete="username" required placeholder={isAdminLogin ? "Enter your admin username" : "Enter your email or admin username"} /></label>
          <label>Password
            <div className="password-field">
              <input name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" required placeholder="Enter your password" />
              <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((shown) => !shown)}>
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>
          {error && <p className="form-message" role="alert">{error}</p>}
          <button type="submit" className="btn btn-primary" disabled={loading}>{loading ? "Signing in…" : "Sign in"}</button>
          {!isAdminLogin && (
            <p>
              New to HostelSync?{" "}
              <Link
                href="/register"
                onClick={(event) => {
                  event.preventDefault();
                  const destination = nextPath?.startsWith("/") && !nextPath.startsWith("//")
                    ? nextPath
                    : "/rooms";
                  router.push(`/register?next=${encodeURIComponent(destination)}`);
                }}
              >
                Create a student account
              </Link>
            </p>
          )}
        </form>
      </section>
    </main>
  );
}
