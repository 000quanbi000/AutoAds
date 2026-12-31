import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireEditor, isAdminRole } from "@/lib/api-auth";
import { encryptToken, redactSecrets } from "@/lib/crypto";
import { checkRateLimitAsync, getClientIp } from "@/lib/rate-limit";
import { testPancakePageConnection } from "@/lib/pancake";

export async function GET() {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const isAdmin = isAdminRole(session.user.role);
    const pages = await db.pancakePageConfig.findMany({
      where: isAdmin ? {} : { ownerId: session.user.id },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        pageId: true,
        pageName: true,
        enabled: true,
        lastSyncedAt: true,
        lastSyncCount: true,
        lastSyncError: true,
        createdAt: true,
      },
    });

    const totalLeads = await db.customerAttribution.count({
      where: isAdmin ? {} : { ownerId: session.user.id },
    });
    const leadsWithAdId = await db.customerAttribution.count({
      where: {
        ...(isAdmin ? {} : { ownerId: session.user.id }),
        adId: { not: null },
      },
    });

    return NextResponse.json({
      success: true,
      pages,
      stats: { totalLeads, leadsWithAdId },
    });
  } catch (error) {
    console.error("[Pancake GET] Lỗi:", redactSecrets(error));
    return NextResponse.json({ error: "Không thể tải cấu hình Pancake." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const ip = getClientIp(request);
    const rl = await checkRateLimitAsync(`pancake:${session.user.id}:${ip}`, 15, 5 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Thao tác quá nhanh. Vui lòng thử lại sau ${rl.retryAfterSeconds} giây.` },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const pageId = String(body.pageId || "").trim();
    const pageName = String(body.pageName || "").trim() || `Fanpage ${pageId}`;
    const pageAccessToken = String(body.pageAccessToken || "").trim();

    if (!pageId || !pageAccessToken) {
      return NextResponse.json(
        { error: "Vui lòng nhập đầy đủ Page ID và Pancake Page Access Token." },
        { status: 400 }
      );
    }

    const check = await testPancakePageConnection(pageId, pageAccessToken);
    if (!check.ok) {
      return NextResponse.json(
        { error: check.error || "Kết nối Pancake thất bại. Kiểm tra lại Page ID & Token." },
        { status: 400 }
      );
    }

    const encrypted = encryptToken(pageAccessToken);
    if (!encrypted) {
      return NextResponse.json({ error: "Không thể mã hóa Token." }, { status: 500 });
    }

    const saved = await db.pancakePageConfig.upsert({
      where: {
        ownerId_pageId: {
          ownerId: session.user.id,
          pageId,
        },
      },
      update: {
        pageName,
        pageAccessToken: encrypted,
        enabled: true,
        lastSyncError: null,
      },
      create: {
        ownerId: session.user.id,
        pageId,
        pageName,
        pageAccessToken: encrypted,
        enabled: true,
      },
      select: {
        id: true,
        pageId: true,
        pageName: true,
        enabled: true,
        lastSyncedAt: true,
        lastSyncCount: true,
        lastSyncError: true,
      },
    });

    return NextResponse.json({
      success: true,
      page: saved,
      message: `Kết nối Pancake thành công (${pageName}, API ${check.apiVersion})!`,
    });
  } catch (error) {
    console.error("[Pancake POST] Lỗi:", redactSecrets(error));
    return NextResponse.json({ error: "Không thể lưu cấu hình Pancake." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Thiếu ID Fanpage cần xóa." }, { status: 400 });
    }

    const existing = await db.pancakePageConfig.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Không tìm thấy Fanpage." }, { status: 404 });
    }
    if (!isAdminRole(session.user.role) && existing.ownerId !== session.user.id) {
      return NextResponse.json({ error: "Không có quyền xóa Fanpage này." }, { status: 403 });
    }

    await db.pancakePageConfig.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[Pancake DELETE] Lỗi:", redactSecrets(error));
    return NextResponse.json({ error: "Không thể xóa Fanpage." }, { status: 500 });
  }
}
