import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: ["error"],
  });

// Keep singleton cached in BOTH development and production to prevent serverless pool exhaustion
globalForPrisma.prisma = prisma;
