import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

function resolvePostgresConnectionString(rawUrl: string | undefined): string {
  if (!rawUrl) return "";
  if (rawUrl.startsWith("prisma+postgres://")) {
    try {
      const parsed = new URL(rawUrl);
      const apiKey = parsed.searchParams.get("api_key");
      if (apiKey) {
        const decoded = JSON.parse(Buffer.from(apiKey, "base64").toString("utf8"));
        if (decoded?.databaseUrl) {
          return decoded.databaseUrl;
        }
      }
    } catch {
      // Fallback to rawUrl if parsing fails
    }
  }
  return rawUrl;
}

const connectionString = resolvePostgresConnectionString(process.env.DATABASE_URL);

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient() {
  const adapter = new PrismaPg({ connectionString });
  return new PrismaClient({ adapter });
}

export const db = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
