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
  const page = parseInt(pageStr, 10) || 1;
  const limit = 20;

  const where = search
    ? {
        OR: [
          { name: { contains: search, mode: "insensitive" as const } },
          { email: { contains: search, mode: "insensitive" as const } },
        ],
      }
    : {};

  const [users, total] = await Promise.all([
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
        _count: {
          select: { adAccounts: true },
        },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    db.user.count({ where }),
  ]);

  return (
    <UsersClient
      users={users.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        image: u.image,
        role: u.role,
        active: u.active,
        adAccountsCount: u._count.adAccounts,
        createdAt: u.createdAt.toISOString(),
      }))}
      currentUserId={session.user.id}
      total={total}
      page={page}
      totalPages={Math.ceil(total / limit)}
      search={search}
    />
  );
}
