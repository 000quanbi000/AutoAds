import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import UsersClient from "@/components/users/users-client";

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; page?: string }>;
}) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    redirect("/403");
  }

  const { search = "", page: pageStr = "1" } = await searchParams;
  const page = parseInt(pageStr);
  const limit = 20;

  const where = search
    ? {
        OR: [
          { name: { contains: search, mode: "insensitive" as const } },
          { email: { contains: search, mode: "insensitive" as const } },
        ],
      }
    : {};

  const [users, total, pendingInvites] = await Promise.all([
    db.user.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
        role: true,
        active: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    db.user.count({ where }),
    db.invitation.count({ where: { accepted: false, expiresAt: { gte: new Date() } } }),
  ]);

  const [invitations] = await Promise.all([
    db.invitation.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  ]);

  return (
    <UsersClient
      users={users.map((u) => ({ ...u, createdAt: u.createdAt.toISOString() }))}
      total={total}
      page={page}
      totalPages={Math.ceil(total / limit)}
      search={search}
      pendingInvites={pendingInvites}
      invitations={invitations.map((inv) => ({
        ...inv,
        expiresAt: inv.expiresAt.toISOString(),
        createdAt: inv.createdAt.toISOString(),
      }))}
    />
  );
}
