import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { type Prisma, PrismaClient } from "@/app/generated/prisma/client";

/** Accepts either the shared client or the client inside a `$transaction`. */
export type DbClient = PrismaClient | Prisma.TransactionClient;

function createPrismaClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set.");
  // Prisma sends times as UTC without an offset, so the database session must
  // use UTC too. Otherwise every stored time is shifted by the server's offset.
  return new PrismaClient({ adapter: new PrismaPg({ connectionString, options: "-c timezone=UTC" }) });
}

// Hot reloads re-run this module in development. Keeping the client on
// globalThis reuses one connection pool instead of opening a new one each time.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
