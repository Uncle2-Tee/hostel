import { getAuthenticatedUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function getAdminContext() {
  const user = await getAuthenticatedUser();
  if (!user) return { user: null, organizationId: null, organizationName: null };

  const membership = await prisma.organizationMember.findFirst({
    where: {
      userId: user.id,
      role: "ADMIN",
      organization: { status: "APPROVED" },
    },
    select: {
      organizationId: true,
      organization: { select: { name: true } },
    },
  });

  if (!membership) return { user, organizationId: null, organizationName: null };
  return {
    user,
    organizationId: membership.organizationId,
    organizationName: membership.organization.name,
  };
}
