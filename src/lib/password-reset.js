import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import nodemailer from "nodemailer";

export const PASSWORD_RESET_CODE_TTL_MS = 10 * 60 * 1000;
export const PASSWORD_RESET_RESEND_COOLDOWN_MS = 60 * 1000;
export const PASSWORD_RESET_MAX_ATTEMPTS = 5;

export function getPasswordResetConfiguration() {
  const port = Number(process.env.SMTP_PORT);
  const secure = process.env.SMTP_SECURE;

  if (
    !process.env.PASSWORD_RESET_SECRET ||
    process.env.PASSWORD_RESET_SECRET.length < 32 ||
    !process.env.SMTP_HOST ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !["true", "false"].includes(secure) ||
    !process.env.SMTP_USER ||
    !process.env.SMTP_PASSWORD ||
    !process.env.SMTP_FROM_EMAIL
  ) {
    return null;
  }

  return {
    resetSecret: process.env.PASSWORD_RESET_SECRET,
    smtp: {
      host: process.env.SMTP_HOST,
      port,
      secure: secure === "true",
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASSWORD,
      },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    },
    from: {
      name: process.env.SMTP_FROM_NAME || "Tripple Blessed Hostel",
      address: process.env.SMTP_FROM_EMAIL,
    },
  };
}

export function createPasswordResetCode() {
  return String(randomInt(100_000, 1_000_000));
}

export function hashPasswordResetCode(code, userId, secret) {
  return createHmac("sha256", secret)
    .update(`${userId}:${code}`)
    .digest("hex");
}

export function passwordResetCodeMatches(code, userId, expectedHash, secret) {
  const actual = Buffer.from(hashPasswordResetCode(code, userId, secret), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function sendPasswordResetCode({ email, code, configuration }) {
  const transporter = nodemailer.createTransport(configuration.smtp);
  await transporter.sendMail({
    from: configuration.from,
    to: email,
    subject: "Your Tripple Blessed Hostel password reset code",
    text: [
      `Your Tripple Blessed Hostel password reset code is ${code}.`,
      "",
      "This code expires in 10 minutes and can only be used once.",
      "If you did not request a password reset, you can ignore this message.",
    ].join("\n"),
  });
}
