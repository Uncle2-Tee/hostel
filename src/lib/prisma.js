import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis;
const databaseUrl = process.env.DATABASE_URL;
const prismaOptions = {
  log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
};

function withConnectionPoolDefaults(url) {
  try {
    const urlWithPoolSettings = new URL(url);
    if (!urlWithPoolSettings.searchParams.has("connection_limit")) {
      const defaultConnectionLimit =
        urlWithPoolSettings.searchParams.get("pgbouncer") === "true" &&
        process.env.NODE_ENV !== "development"
          ? "1"
          : "5";
      urlWithPoolSettings.searchParams.set("connection_limit", defaultConnectionLimit);
    }
    if (!urlWithPoolSettings.searchParams.has("pool_timeout")) {
      urlWithPoolSettings.searchParams.set("pool_timeout", "30");
    }
    if (!urlWithPoolSettings.searchParams.has("connect_timeout")) {
      urlWithPoolSettings.searchParams.set("connect_timeout", "15");
    }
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
