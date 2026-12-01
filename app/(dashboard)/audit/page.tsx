import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import AuditClient from "@/components/audit/audit-client";

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; action?: string; resource?: string }>;
}) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    redirect("/403");
  }

  const { page: pageStr = "1", action = "", resource = "" } = await searchParams;
  const page = parseInt(pageStr);
  const limit = 30;

  const where: Record<string, unknown> = {};
  if (action) where.action = { contains: action, mode: "insensitive" };
  if (resource) where.resource = resource;

  const [logs, total] = await Promise.all([
    db.auditLog.findMany({
      where,
      include: {
        user: { select: { id: true, name: true, email: true, image: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    db.auditLog.count({ where }),
  ]);

  // Distinct resources for filter
  const resources = await db.auditLog.groupBy({
    by: ["resource"],
    _count: true,
  });

  return (
    <AuditClient
      logs={logs.map((l) => ({ ...l, createdAt: l.createdAt.toISOString() }))}
      total={total}
      page={page}
      totalPages={Math.ceil(total / limit)}
      filterAction={action}
      filterResource={resource}
      resources={resources.map((r) => r.resource)}
    />
  );
}
