import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import {
  createSessionToken,
  hashSessionToken,
  isSameOrigin,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  SESSION_NON_REMEMBERED_MAX_AGE_SECONDS,
  hashPassword,
  verifyPassword,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function secureStringEqual(actual, expected) {
  const actualBuffer = Buffer.from(actual);
  const expectedBuffer = Buffer.from(expected);
  return (
    actualBuffer.length === expectedBuffer.length &&
    timingSafeEqual(actualBuffer, expectedBuffer)
  );
}

async function provisionConfiguredAdmin(username) {
  const organization = await prisma.organization.findFirst({
    where: { status: "APPROVED" },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (!organization) {
    throw new Error("No approved organization is available for the configured administrator.");
  }

  const emailAlias = createHash("sha256").update(username).digest("hex");
  const user = await prisma.user.upsert({
    where: { username },
    update: {},
    create: {
      email: `${emailAlias}@admin.hostelsync.local`,
      username,
      passwordHash: hashPassword(randomBytes(32).toString("base64url")),
      firstName: "Tripple Blessed Hostel",
      lastName: "Administrator",
    },
  });
  if (user.status !== "ACTIVE") return { user: null, adminMembership: null };

  const adminMembership = await prisma.organizationMember.upsert({
    where: {
      organizationId_userId: {
        organizationId: organization.id,
        userId: user.id,
      },
    },
    update: { role: "ADMIN" },
    create: {
      organizationId: organization.id,
      userId: user.id,
      role: "ADMIN",
    },
    select: { id: true },
  });
  return { user, adminMembership };
}

export async function POST(request) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Enter your email address or username and password." },
      { status: 400 }
    );
  }

  const isEmailField = typeof body.email === "string";
  const identifier = isEmailField
    ? body.email.trim()
    : typeof body.identifier === "string"
      ? body.identifier.trim()
      : "";
  const password = typeof body.password === "string" ? body.password : "";
  const isEmail = identifier.includes("@");
  const identifierLabel = isEmail ? "Email" : "Username";
  const rememberMe = body.rememberMe === true;
  const sessionMaxAgeSeconds = rememberMe
    ? SESSION_MAX_AGE_SECONDS
    : SESSION_NON_REMEMBERED_MAX_AGE_SECONDS;
  if (
    !identifier ||
    !password ||
    identifier.length > 254 ||
    password.length > 128 ||
    (isEmailField && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier))
  ) {
    return NextResponse.json(
      { error: "Enter a valid email address or username and password." },
      { status: 400 }
    );
  }

  try {
    const normalizedIdentifier = identifier.toLowerCase();
    const configuredAdminUsername = process.env.ADMIN_USERNAME?.trim().toLowerCase();
    const configuredAdminPassword = process.env.ADMIN_PASSWORD;
    let user;
    let adminMembership;

    if (
      configuredAdminUsername &&
      configuredAdminPassword &&
      normalizedIdentifier === configuredAdminUsername
    ) {
      if (!secureStringEqual(password, configuredAdminPassword)) {
        return NextResponse.json(
          { error: `${identifierLabel} or password is incorrect.` },
          { status: 401 }
        );
      }

      ({ user, adminMembership } = await provisionConfiguredAdmin(configuredAdminUsername));
      if (!user) {
        return NextResponse.json(
          { error: `${identifierLabel} or password is incorrect.` },
          { status: 401 }
        );
      }
    } else {
      user = isEmail
        ? await prisma.user.findUnique({ where: { email: normalizedIdentifier } })
        : await prisma.user.findUnique({ where: { username: normalizedIdentifier } });
      if (!user || user.status !== "ACTIVE" || !verifyPassword(password, user.passwordHash)) {
        return NextResponse.json(
          { error: `${identifierLabel} or password is incorrect.` },
          { status: 401 }
        );
      }

      adminMembership = await prisma.organizationMember.findFirst({
        where: {
          userId: user.id,
          role: "ADMIN",
          organization: { status: "APPROVED" },
        },
        select: { id: true },
      });
      if (isEmail ? adminMembership : !adminMembership) {
        return NextResponse.json(
          { error: `${identifierLabel} or password is incorrect.` },
          { status: 401 }
        );
      }
    }

    const token = createSessionToken();
    await prisma.authSession.create({
      data: {
        userId: user.id,
        tokenHash: hashSessionToken(token),
        expiresAt: new Date(Date.now() + sessionMaxAgeSeconds * 1000),
      },
    });

    const response = NextResponse.json({
      message: "Signed in.",
      isAdmin: Boolean(adminMembership),
    });
    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      ...(rememberMe ? { maxAge: sessionMaxAgeSeconds } : {}),
    });
    return response;
  } catch (error) {
    console.error("Sign-in failed:", error);
    return NextResponse.json(
      { error: "Sign-in is unavailable. Check the database configuration and try again." },
      { status: 503 }
    );
  }
}
