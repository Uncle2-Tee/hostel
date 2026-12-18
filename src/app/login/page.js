"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Building2, Eye, EyeOff, LockKeyhole, UserRound } from "lucide-react";
import { LoginPageSkeleton } from "@/components/page-skeletons";

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginPageSkeleton />}>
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
          rememberMe: form.get("rememberMe") === "on",
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not sign in.");

      const destination = result.isAdmin
        ? "/dashboard"
        : nextPath?.startsWith("/") && !nextPath.startsWith("//")
          ? nextPath
          : "/rooms";
      router.replace(destination);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main>
      <section className="login-page signin-page">
        <form className="login-card signin-card" onSubmit={submit}>
          <div className="login-brand-mark" aria-hidden="true"><Building2 size={34} /></div>
          <h1>{isAdminLogin ? "Welcome Back, Admin" : "Welcome Back"}</h1>
          <p className="login-subtitle">Sign in to continue</p>
          <div className="login-input-wrap">
            <UserRound className="login-input-icon" size={21} aria-hidden="true" />
            <input
              name="identifier"
              type="text"
              autoComplete="username"
              required
              aria-label={isAdminLogin ? "Admin username" : "Username or Email"}
              placeholder={isAdminLogin ? "Admin username" : "Username or Email"}
            />
          </div>
          <div className="login-input-wrap password-field">
            <LockKeyhole className="login-input-icon" size={21} aria-hidden="true" />
            <input
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              aria-label="Password"
              placeholder="Password"
            />
            <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((shown) => !shown)}>
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          {!isAdminLogin && (
            <div className="signin-aux">
              <label className="signin-options">
                <input name="rememberMe" type="checkbox" />
                <span>Remember Me</span>
              </label>
              <Link href="/forgot-password">Forgot Password?</Link>
            </div>
          )}
          {error && <p className="form-message" role="alert">{error}</p>}
          <button type="submit" className="btn btn-primary login-submit" disabled={loading}>
            <span>{loading ? "Signing in…" : "Login"}</span>
            <span className="login-submit-arrow"><ArrowRight size={21} /></span>
          </button>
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
