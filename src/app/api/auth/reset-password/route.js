import { NextResponse } from "next/server";
import { hashPassword, isSameOrigin } from "@/lib/auth";
import {
  getPasswordResetConfiguration,
  passwordResetCodeMatches,
  PASSWORD_RESET_MAX_ATTEMPTS,
} from "@/lib/password-reset";
import { prisma } from "@/lib/prisma";

const invalidCodeResponse = {
  error: "That reset code is invalid or expired. Request a new code and try again.",
};

export async function POST(request) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Enter your email, reset code, and new password." }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Enter your email, reset code, and new password." }, { status: 400 });
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const code = typeof body.code === "string" ? body.code.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    !/^\d{6}$/.test(code) ||
    password.length < 8 ||
    password.length > 128
  ) {
    return NextResponse.json(
      { error: "Enter a valid email, six-digit code, and password of at least 8 characters." },
      { status: 400 }
    );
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
      select: { id: true, status: true },
    });
    if (!user || user.status !== "ACTIVE") {
      return NextResponse.json(invalidCodeResponse, { status: 400 });
    }

    const reset = await prisma.passwordResetCode.findUnique({
      where: { userId: user.id },
    });
    const now = new Date();
    if (
      !reset ||
      reset.expiresAt <= now ||
      reset.attempts >= PASSWORD_RESET_MAX_ATTEMPTS
    ) {
      return NextResponse.json(invalidCodeResponse, { status: 400 });
    }

    if (!passwordResetCodeMatches(code, user.id, reset.codeHash, configuration.resetSecret)) {
      await prisma.passwordResetCode.updateMany({
        where: {
          id: reset.id,
          attempts: { lt: PASSWORD_RESET_MAX_ATTEMPTS },
          expiresAt: { gt: now },
        },
        data: { attempts: { increment: 1 } },
      });
      return NextResponse.json(invalidCodeResponse, { status: 400 });
    }

    const passwordHash = hashPassword(password);
    const changed = await prisma.$transaction(async (transaction) => {
      const claimed = await transaction.passwordResetCode.updateMany({
        where: {
          id: reset.id,
          codeHash: reset.codeHash,
          attempts: { lt: PASSWORD_RESET_MAX_ATTEMPTS },
          expiresAt: { gt: now },
        },
        data: { attempts: PASSWORD_RESET_MAX_ATTEMPTS },
      });
      if (claimed.count !== 1) return false;

      await transaction.user.update({
        where: { id: user.id },
        data: { passwordHash },
      });
      await transaction.authSession.deleteMany({ where: { userId: user.id } });
      await transaction.passwordResetCode.deleteMany({ where: { userId: user.id } });
      return true;
    });

    if (!changed) {
      return NextResponse.json(invalidCodeResponse, { status: 400 });
    }

    return NextResponse.json({ message: "Password updated. You can now sign in." });
  } catch (error) {
    console.error("Password reset failed:", error?.code || "RESET_ERROR");
    return NextResponse.json(
      { error: "Password recovery is not available right now. Please try again later." },
      { status: 503 }
    );
  }
}
