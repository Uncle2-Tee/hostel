import { NextResponse } from "next/server";
import { isSameOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const maxTrackedRequests = 20;

export async function POST(request) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }
  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { error: "Maintenance requests are unavailable until the database is configured." },
      { status: 503 }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request status query." }, { status: 400 });
  }

  const requestIds = body?.requestIds;
  if (
    !Array.isArray(requestIds) ||
    requestIds.length > maxTrackedRequests ||
    requestIds.some((id) => typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(id))
  ) {
    return NextResponse.json({ error: "Invalid request status query." }, { status: 400 });
  }

  if (!requestIds.length) {
    return NextResponse.json({ requests: [] }, { headers: { "Cache-Control": "no-store" } });
  }

  try {
    const requests = await prisma.maintenanceRequest.findMany({
      where: {
        id: { in: [...new Set(requestIds)] },
        studentId: null,
      },
      select: { id: true, title: true, status: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(
      { requests },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Could not load public maintenance request statuses:", error);
    return NextResponse.json(
      { error: "Could not load request statuses." },
      { status: 503 }
    );
  }
}