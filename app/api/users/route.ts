import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { createAuditLog } from "@/lib/audit";
import { hashPassword } from "@/lib/password";
import type { Role } from "@prisma/client";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = req.nextUrl;
  const search = searchParams.get("search") ?? "";
  const page = parseInt(searchParams.get("page") ?? "1", 10);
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

  const serialized = users.map((u) => ({
    ...u,
    adAccountsCount: u._count.adAccounts,
    createdAt: u.createdAt.toISOString(),
  }));

  return NextResponse.json({
    users: serialized,
    total,
    page,
    totalPages: Math.ceil(total / limit),
  });
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const email = String(body.email || "").trim().toLowerCase();
    const name = String(body.name || "").trim();
    const password = String(body.password || "").trim();
    const role = (body.role || "USER") as Role;

    if (!email || !password) {
      return NextResponse.json(
        { error: "Vui lòng nhập đầy đủ Email và Mật khẩu cho nhân sự." },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json(
        { error: "Mật khẩu tối thiểu phải có 6 ký tự." },
        { status: 400 }
      );
    }

    const existing = await db.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        { error: `Email "${email}" đã tồn tại trong hệ thống.` },
        { status: 409 }
      );
    }

    const created = await db.user.create({
      data: {
        email,
        name: name || email.split("@")[0],
        passwordHash: hashPassword(password),
        role,
        active: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        active: true,
        createdAt: true,
      },
    });

    await createAuditLog({
      userId: session.user.id!,
      action: "CREATE_USER",
      resource: "User",
      resourceId: created.id,
      metadata: { email: created.email, role: created.role },
    });

    return NextResponse.json({
      ...created,
      createdAt: created.createdAt.toISOString(),
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Không thể tạo tài khoản";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const { id, role, active, name, newPassword } = body;

  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const updateData: Record<string, unknown> = {};
  if (role !== undefined) updateData.role = role;
  if (active !== undefined) updateData.active = active;
  if (name !== undefined && String(name).trim()) updateData.name = String(name).trim();
  if (newPassword && String(newPassword).trim()) {
    if (String(newPassword).trim().length < 6) {
      return NextResponse.json(
        { error: "Mật khẩu mới tối thiểu phải có 6 ký tự." },
        { status: 400 }
      );
    }
    updateData.passwordHash = hashPassword(String(newPassword));
  }

  const user = await db.user.update({
    where: { id },
    data: updateData,
    select: { id: true, name: true, email: true, role: true, active: true },
  });

  await createAuditLog({
    userId: session.user.id!,
    action: newPassword
      ? "RESET_PASSWORD"
      : role !== undefined
      ? "UPDATE_ROLE"
      : "UPDATE_STATUS",
    resource: "User",
    resourceId: id,
    metadata: { role, active, passwordChanged: Boolean(newPassword) },
  });

  return NextResponse.json(user);
}
