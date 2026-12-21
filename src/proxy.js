import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "./lib/auth-constants";

const publicAuthPaths = new Set(["/login", "/register", "/forgot-password"]);

export function proxy(request) {
  const { pathname, search } = request.nextUrl;
  const hasSessionCookie = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
  if (pathname === "/admin") {
    return NextResponse.redirect(
      new URL(hasSessionCookie ? "/dashboard" : "/login?next=%2Fdashboard", request.url)
    );
  }
  if (!hasSessionCookie && !publicAuthPaths.has(pathname)) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api/|_next/static|_next/image|.*\\..*).*)"],
};
