import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import {
  createSessionToken,
  hashPassword,
  hashSessionToken,
  isSameOrigin,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(request) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Enter valid registration details." }, { status: 400 });
  }

  const fullName = typeof body.fullName === "string" ? body.fullName.trim().replace(/\s+/g, " ") : "";
  const nameParts = fullName ? fullName.split(" ") : [];
  const firstName = nameParts[0] ?? (typeof body.firstName === "string" ? body.firstName.trim() : "");
  const lastName = nameParts.length > 1
    ? nameParts.slice(1).join(" ")
    : typeof body.lastName === "string"
      ? body.lastName.trim()
      : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const institution = typeof body.institution === "string" ? body.institution.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const publicInitialsConsent = body.publicInitialsConsent === true;
  const studentNumber = `STU-${randomBytes(16).toString("hex").toUpperCase()}`;

  if (
    firstName.length < 1 ||
    firstName.length > 80 ||
    lastName.length < 1 ||
    lastName.length > 80 ||
    (fullName.length > 0 && fullName.length > 161) ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    institution.length > 160 ||
    password.length < 8 ||
    password.length > 128
  ) {
    return NextResponse.json(
      { error: "Provide valid details and a password of at least 8 characters." },
      { status: 400 }
    );
  }

  const token = createSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
  const passwordHash = hashPassword(password);

  try {
    await prisma.$transaction(async (transaction) => {
      const user = await transaction.user.create({
        data: {
          firstName,
          lastName,
          email,
          passwordHash,
          publicInitialsConsent,
          student: {
            create: {
              studentNumber,
              institution: institution || null,
            },
          },
        },
      });

      await transaction.authSession.create({
        data: {
          userId: user.id,
          tokenHash: hashSessionToken(token),
          expiresAt,
        },
      });
    });

    const response = NextResponse.json({ message: "Account created." }, { status: 201 });
    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
    return response;
  } catch (error) {
    if (error?.code === "P2002") {
      return NextResponse.json(
        { error: "That email address is already registered." },
        { status: 409 }
      );
    }

    console.error("Student registration failed:", error);
    return NextResponse.json(
      { error: "Registration is unavailable. Check the database configuration and try again." },
      { status: 503 }
    );
  }
}
