import { cookies } from "next/headers";
import { io } from "next/cache";
import { getAuthenticatedUser, hashSessionToken, SESSION_COOKIE } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function getAdminContext() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return { user: null, organizationId: null, organizationName: null };

  await io();
  const membership = await prisma.organizationMember.findFirst({
    where: {
      role: "ADMIN",
      organization: { status: "APPROVED" },
      user: {
        status: "ACTIVE",
        sessions: {
          some: {
            tokenHash: hashSessionToken(token),
            expiresAt: { gt: new Date() },
          },
        },
      },
    },
    select: {
      organizationId: true,
      organization: { select: { name: true } },
      user: {
        select: { id: true, email: true, firstName: true, lastName: true },
      },
    },
  });

  if (membership) {
    return {
      user: membership.user,
      organizationId: membership.organizationId,
      organizationName: membership.organization.name,
    };
  }

  const user = await getAuthenticatedUser();
  if (!user) return { user: null, organizationId: null, organizationName: null };
  return { user, organizationId: null, organizationName: null };
}
