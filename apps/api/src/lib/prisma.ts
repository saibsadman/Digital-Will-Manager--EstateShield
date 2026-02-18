import { PrismaClient } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

// keep a single instance in dev (tsx watch reloads)
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

const DATABASE_URL = process.env.DATABASE_URL ?? "file:./dev.db";
// Ensure it starts with file:
const url = DATABASE_URL.startsWith("file:") ? DATABASE_URL : `file:${DATABASE_URL}`;

const adapter = new PrismaBetterSqlite3({ url });

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter,
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;