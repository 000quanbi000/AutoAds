import { NextResponse } from "next/server";
import { requireAuth, isAdminRole } from "@/lib/api-auth";
import { buildLiveExecutiveRangeReport } from "@/lib/sheet-report";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse || !session) return errorResponse!;

    const body = await request.json().catch(() => ({}));
    const sinceYmd = String(body.sinceYmd || "").trim();
    const untilYmd = String(body.untilYmd || "").trim();
    const configId = body.configId ? String(body.configId) : "ALL";
    const branchFilter = body.branchFilter ? String(body.branchFilter) : "all";

    if (!/^\d{4}-\d{2}-\d{2}$/.test(sinceYmd) || !/^\d{4}-\d{2}-\d{2}$/.test(untilYmd)) {
      return NextResponse.json(
        { success: false, error: "Khoảng ngày không hợp lệ (YYYY-MM-DD)." },
        { status: 400 }
      );
    }

    const result = await buildLiveExecutiveRangeReport({
      ownerId: session.user.id,
      isAdmin: isAdminRole(session.user.role),
      sinceYmd,
      untilYmd,
      configId,
      branchFilter,
    });

    if (!result.ok) {
      return NextResponse.json(
        { success: false, error: result.error || "Không thể quét báo cáo khoảng ngày." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      sinceYmd,
      untilYmd,
      syncedAccounts: result.syncedAccounts,
      syncErrors: result.syncErrors || 0,
      firstError: result.firstError || null,
      totalAccounts: result.totalAccounts,
      profileCount: result.profileCount,
      entries: result.entries,
    });
  } catch (error) {
    console.error("[Sheet Live Range POST] Lỗi:", error);
    return NextResponse.json(
      { success: false, error: "Lỗi máy chủ khi quét báo cáo khoảng ngày từ Facebook." },
      { status: 500 }
    );
  }
}
