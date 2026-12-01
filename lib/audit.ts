import { db } from "@/lib/db";
import { Prisma } from "@prisma/client";

interface AuditLogInput {
  userId: string;
  action: string;
  resource: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
}

export async function createAuditLog(input: AuditLogInput) {
  try {
    await db.auditLog.create({
      data: {
        userId: input.userId,
        action: input.action,
        resource: input.resource,
        resourceId: input.resourceId ?? null,
        metadata: input.metadata !== undefined
          ? (input.metadata as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      },
    });
  } catch (err) {
    // Don't let audit log failure break the main request
    console.error("[AuditLog] Failed to create audit log:", err);
  }
}
