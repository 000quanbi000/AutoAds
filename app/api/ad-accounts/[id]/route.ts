import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { type AdAccountStatus } from "@prisma/client";
import { requireEditor, isAdminRole } from "@/lib/api-auth";
import { syncFacebookCampaignsDetailed } from "@/lib/facebook-api";
import { encryptToken } from "@/lib/crypto";

function sanitizeAccount<T extends { accessToken?: string | null }>(acc: T) {
  const { accessToken, ...rest } = acc;
  return {
    ...rest,
    hasToken: Boolean(accessToken),
  };
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const { id } = await params;

    const existing = await db.adAccount.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Không tìm thấy tài khoản BM" }, { status: 404 });
    }
    if (!isAdminRole(session.user.role) && existing.ownerId !== session.user.id) {
      return NextResponse.json({ success: false, error: "Bạn không có quyền sửa tài khoản BM này" }, { status: 403 });
    }

    const body = await request.json();
    const { name, fbAccountId, balance, currency, status, accessToken, clearToken, syncNow } = body;

    if (syncNow) {
      const syncResult = await syncFacebookCampaignsDetailed(id);
      if (!syncResult.ok) {
        return NextResponse.json(
          {
            success: false,
            error:
              syncResult.error ||
              "Không thể đồng bộ từ Facebook. Kiểm tra lại mã act_xxx và Access Token.",
          },
          { status: 400 }
        );
      }
      return NextResponse.json({
        success: true,
        synced: true,
        syncedCount: syncResult.syncedCount,
      });
    }

    const updateData: Record<string, unknown> = {};
    if (name !== undefined && String(name).trim()) updateData.name = String(name).trim();
    if (fbAccountId !== undefined) {
      updateData.fbAccountId = fbAccountId ? String(fbAccountId).trim() : null;
    }
    if (status !== undefined) updateData.status = status as AdAccountStatus;
    if (balance !== undefined && balance !== "") {
      const parsed = parseFloat(String(balance));
      if (!Number.isNaN(parsed)) updateData.balance = parsed;
    }
    if (currency !== undefined && currency) {
      updateData.currency = String(currency).toUpperCase();
    }
    if (clearToken) {
      updateData.accessToken = null;
    } else if (accessToken && String(accessToken).trim()) {
      updateData.accessToken = encryptToken(String(accessToken));
    }

    const updated = await db.adAccount.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json(sanitizeAccount(updated));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const { id } = await params;
    const existing = await db.adAccount.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Không tìm thấy tài khoản BM" }, { status: 404 });
    }
    if (!isAdminRole(session.user.role) && existing.ownerId !== session.user.id) {
      return NextResponse.json({ success: false, error: "Bạn không có quyền xóa tài khoản BM này" }, { status: 403 });
    }

    await db.adAccount.delete({
      where: { id },
    });
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
