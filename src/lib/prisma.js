import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis;
const databaseUrl = process.env.DATABASE_URL;
const connectionUrl = databaseUrl
  ? (() => {
      if (process.env.NODE_ENV !== "development") return databaseUrl;
      const url = new URL(databaseUrl);
      const connectionLimit = Number(url.searchParams.get("connection_limit") ?? 1);
      if (Number.isFinite(connectionLimit) && connectionLimit < 3) {
        url.searchParams.set("connection_limit", "3");
      }
      return url.toString();
    })()
  : undefined;

const prismaOptions = {
  log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
};
if (connectionUrl) prismaOptions.datasources = { db: { url: connectionUrl } };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient(prismaOptions);

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
