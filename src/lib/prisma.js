import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis;
const databaseUrl = process.env.DATABASE_URL;
const prismaOptions = {
  log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
};

function withConnectionPoolDefaults(url) {
  try {
    const urlWithPoolSettings = new URL(url);
    urlWithPoolSettings.searchParams.set("connection_limit", "5");
    urlWithPoolSettings.searchParams.set("pool_timeout", "30");
    urlWithPoolSettings.searchParams.set("connect_timeout", "15");
    return urlWithPoolSettings.toString();
  } catch {
    return url;
  }
}

if (databaseUrl) {
  prismaOptions.datasources = { db: { url: withConnectionPoolDefaults(databaseUrl) } };
}

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient(prismaOptions);

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
