import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  hashSessionToken,
  isSameOrigin,
  SESSION_COOKIE,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(request) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    try {
      await prisma.authSession.deleteMany({
        where: { tokenHash: hashSessionToken(token) },
      });
    } catch (error) {
      console.error("Student sign-out failed:", error);
      return NextResponse.json({ error: "Could not end the session." }, { status: 503 });
    }
  }

  const response = NextResponse.json({ message: "Signed out." });
  response.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
