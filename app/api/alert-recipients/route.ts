import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, requireEditor, getOwnerWhere, isAdminRole } from "@/lib/api-auth";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET() {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse || !session) return errorResponse!;

    const recipients = await db.alertRecipient.findMany({
      where: getOwnerWhere(session),
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json(recipients);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const body = await request.json();
    const email = String(body.email || "").trim().toLowerCase();
    const name = body.name ? String(body.name).trim() : null;

    if (!email || !EMAIL_REGEX.test(email)) {
      return NextResponse.json(
        { success: false, error: "Địa chỉ email không hợp lệ." },
        { status: 400 }
      );
    }

    const existing = await db.alertRecipient.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        { success: false, error: `Email "${email}" đã có trong danh sách nhận cảnh báo.` },
        { status: 409 }
      );
    }

    const created = await db.alertRecipient.create({
      data: {
        ownerId: session.user.id,
        email,
        name,
        enabled: true,
      },
    });

    return NextResponse.json(created);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const body = await request.json();
    const { id, enabled, name } = body;
    if (!id) {
      return NextResponse.json({ success: false, error: "Thiếu mã bản ghi." }, { status: 400 });
    }

    const existing = await db.alertRecipient.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Không tìm thấy email này." }, { status: 404 });
    }
    if (!isAdminRole(session.user.role) && existing.ownerId !== session.user.id) {
      return NextResponse.json({ success: false, error: "Bạn không có quyền sửa email này." }, { status: 403 });
    }

    const updated = await db.alertRecipient.update({
      where: { id },
      data: {
        ...(enabled !== undefined ? { enabled: Boolean(enabled) } : {}),
        ...(name !== undefined ? { name: name ? String(name).trim() : null } : {}),
      },
    });

    return NextResponse.json(updated);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ success: false, error: "Thiếu mã bản ghi." }, { status: 400 });
    }

    const existing = await db.alertRecipient.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Không tìm thấy email này." }, { status: 404 });
    }
    if (!isAdminRole(session.user.role) && existing.ownerId !== session.user.id) {
      return NextResponse.json({ success: false, error: "Bạn không có quyền xóa email này." }, { status: 403 });
    }

    await db.alertRecipient.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
