import { NextResponse } from "next/server";
import { connection } from "next/server";
import { getAuthenticatedUser, isSameOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

async function getStudentUser() {
  const user = await getAuthenticatedUser();
  if (!user) {
    throw Object.assign(new Error("Sign in to manage your privacy settings."), { status: 401 });
  }

  const student = await prisma.studentProfile.findUnique({
    where: { userId: user.id },
    select: { userId: true },
  });
  if (!student) {
    throw Object.assign(new Error("A student account is required."), { status: 403 });
  }

  return user;
}

function handleError(error, operation) {
  if (error.status) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error(operation, error);
  return NextResponse.json(
    { error: "Your privacy setting is temporarily unavailable." },
    { status: 503 }
  );
}

export async function GET() {
  await connection();
  try {
    const user = await getStudentUser();
    const profile = await prisma.user.findUnique({
      where: { id: user.id },
      select: { publicInitialsConsent: true },
    });
    if (!profile) {
      return NextResponse.json({ error: "Student account not found." }, { status: 404 });
    }

    return NextResponse.json(
      { publicInitialsConsent: profile.publicInitialsConsent },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    return handleError(error, "Could not load student homepage privacy preference:");
  }
}

export async function PATCH(request) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }

  await connection();
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Choose a valid privacy setting." }, { status: 400 });
  }
  if (typeof body?.publicInitialsConsent !== "boolean") {
    return NextResponse.json({ error: "Choose a valid privacy setting." }, { status: 400 });
  }

  try {
    const user = await getStudentUser();
    const profile = await prisma.user.update({
      where: { id: user.id },
      data: { publicInitialsConsent: body.publicInitialsConsent },
      select: { publicInitialsConsent: true },
    });

    return NextResponse.json(
      { publicInitialsConsent: profile.publicInitialsConsent },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    return handleError(error, "Could not update student homepage privacy preference:");
  }
}
