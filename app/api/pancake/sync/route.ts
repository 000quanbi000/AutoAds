import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireCronOrEditor, isAdminRole } from "@/lib/api-auth";
import { syncPancakePageLeads } from "@/lib/pancake";
import { redactSecrets } from "@/lib/crypto";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const { isCron, session, errorResponse } = await requireCronOrEditor(request);
    if (errorResponse) return errorResponse;

    const body = await request.json().catch(() => ({}));
    const configId = body.configId ? String(body.configId) : null;
    const daysBack = Math.max(1, Math.min(30, Number(body.daysBack) || 7));
    const isAdmin = isCron || isAdminRole(session?.user?.role);

    const pages = await db.pancakePageConfig.findMany({
      where: {
        enabled: true,
        ...(configId ? { id: configId } : {}),
        ...(isAdmin ? {} : { ownerId: session?.user?.id }),
      },
      select: { id: true },
    });

    if (pages.length === 0) {
      return NextResponse.json(
        { success: false, error: "Chưa có Fanpage Pancake nào được kết nối." },
        { status: 400 }
      );
    }

    const results = [];
    let totalSaved = 0;
    let totalResolvedAds = 0;

    for (const p of pages) {
      const r = await syncPancakePageLeads(p.id, daysBack);
      results.push(r);
      totalSaved += r.savedLeads;
      totalResolvedAds += r.resolvedAdsCount;
    }

    return NextResponse.json({
      success: results.some((r) => r.ok),
      syncedPages: pages.length,
      totalSavedLeads: totalSaved,
      totalResolvedAds,
      results,
      message: `Đã đồng bộ ${totalSaved} khách có SĐT từ ${pages.length} Fanpage Pancake (truy ngược ${totalResolvedAds} bài quảng cáo từ Meta API).`,
    });
  } catch (error) {
    console.error("[Pancake Sync POST] Lỗi:", redactSecrets(error));
    return NextResponse.json(
      { success: false, error: "Lỗi khi đồng bộ dữ liệu từ Pancake." },
      { status: 500 }
    );
  }
}
