import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { createAuditLog } from "@/lib/audit";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;

  // Prevent self-deletion
  if (session.user.id === id) {
    return NextResponse.json({ error: "Cannot disable your own account" }, { status: 400 });
  }

  // Soft-delete: set active = false instead of hard delete
  const user = await db.user.update({
    where: { id },
    data: { active: false },
    select: { id: true, name: true, email: true },
  });

  await createAuditLog({
    userId: session.user.id!,
    action: "DELETE",
    resource: "User",
    resourceId: id,
    metadata: { email: user.email },
  });

  return NextResponse.json({ ok: true, user });
}
