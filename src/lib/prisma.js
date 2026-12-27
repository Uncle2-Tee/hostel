import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis;
const databaseUrl = process.env.DATABASE_URL;

function parsePositiveInteger(value, name) {
  if (value === null) return null;

  const parsedValue = Number(value);
  if (!Number.isSafeInteger(parsedValue) || parsedValue <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return parsedValue;
}

function createPrismaClient() {
  if (!databaseUrl) {
    throw new Error("DATABASE_URL must be set to initialize Prisma.");
  }

  const connectionUrl = new URL(databaseUrl);
  const connectionLimit = parsePositiveInteger(
    connectionUrl.searchParams.get("connection_limit"),
    "DATABASE_URL connection_limit",
  );
  const connectTimeoutSeconds = parsePositiveInteger(
    connectionUrl.searchParams.get("connect_timeout"),
    "DATABASE_URL connect_timeout",
  );
  const isPgbouncer = connectionUrl.searchParams.get("pgbouncer") === "true";

  connectionUrl.searchParams.delete("connection_limit");
  connectionUrl.searchParams.delete("pool_timeout");
  connectionUrl.searchParams.delete("connect_timeout");
  connectionUrl.searchParams.delete("pgbouncer");

  const adapter = new PrismaPg({
    connectionString: connectionUrl.toString(),
    max: connectionLimit ?? (isPgbouncer && process.env.NODE_ENV !== "development" ? 1 : 5),
    connectionTimeoutMillis: (connectTimeoutSeconds ?? 15) * 1000,
  });

  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

export const prisma =
  globalForPrisma.prisma ??
  createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
