import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  createPasswordResetCode,
  getPasswordResetConfiguration,
  hashPasswordResetCode,
  PASSWORD_RESET_CODE_TTL_MS,
  PASSWORD_RESET_RESEND_COOLDOWN_MS,
  sendPasswordResetCode,
} from "@/lib/password-reset";
import { isSameOrigin } from "@/lib/auth";

const genericResponse = {
  message: "If an active account matches, a reset code will be emailed. If it does not arrive, wait a minute and try again.",
};

export async function POST(request) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Enter the email address for your account." }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Enter the email address for your account." }, { status: 400 });
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }

  const configuration = getPasswordResetConfiguration();
  if (!configuration) {
    return NextResponse.json(
      { error: "Password recovery is not available right now. Please try again later." },
      { status: 503 }
    );
  }

  try {
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, status: true },
    });
    if (!user || user.status !== "ACTIVE") {
      return NextResponse.json(genericResponse, { status: 202 });
    }

    const now = new Date();
    const existing = await prisma.passwordResetCode.findUnique({
      where: { userId: user.id },
      select: { sentAt: true },
    });
    if (
      existing &&
      now.getTime() - existing.sentAt.getTime() < PASSWORD_RESET_RESEND_COOLDOWN_MS
    ) {
      return NextResponse.json(genericResponse, { status: 202 });
    }

    const code = createPasswordResetCode();
    const codeHash = hashPasswordResetCode(
      code,
      user.id,
      configuration.resetSecret
    );
    await prisma.passwordResetCode.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        codeHash,
        expiresAt: new Date(now.getTime() + PASSWORD_RESET_CODE_TTL_MS),
        sentAt: now,
        attempts: 0,
      },
      update: {
        codeHash,
        expiresAt: new Date(now.getTime() + PASSWORD_RESET_CODE_TTL_MS),
        sentAt: now,
        attempts: 0,
      },
    });

    try {
      await sendPasswordResetCode({ email: user.email, code, configuration });
    } catch (error) {
      await prisma.passwordResetCode.deleteMany({
        where: { userId: user.id, codeHash },
      });
      console.error("Password reset email delivery failed:", error?.code || "SMTP_ERROR");
      return NextResponse.json(genericResponse, { status: 202 });
    }

    return NextResponse.json(genericResponse, { status: 202 });
  } catch (error) {
    console.error("Password reset request failed:", error?.code || "REQUEST_ERROR");
    return NextResponse.json(genericResponse, { status: 202 });
  }
}
