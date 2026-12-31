import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireCronOrEditor, isAdminRole } from "@/lib/api-auth";

function normKey(s: string): string {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}

/**
 * POST /api/sheet-reports/actuals
 * Hỗ trợ 2 chế độ:
 * 1) Cập nhật trực tiếp từ giao diện App theo ID dòng:
 *    { items: [{ id: string, actualVisits: number, actualRevenue: number }] }
 * 2) Đồng bộ 2 chiều từ Google Sheet Chốt Sale / CRM (xác thực qua Bearer CRON_SECRET hoặc session Editor):
 *    { rows: [{ reportDate: "YYYY-MM-DD", staffLabel: "Quân", serviceName: "Mũi", timeSlot?: "17h"|"24h", actualVisits: number, actualRevenue: number }] }
 */
export async function POST(request: Request) {
  try {
    const { isCron, session, errorResponse } = await requireCronOrEditor(request);
    if (errorResponse) return errorResponse;

    const body = await request.json().catch(() => ({}));
    const isAdmin = isCron || isAdminRole(session?.user?.role);

    // ── CHẾ ĐỘ 1: CẬP NHẬT THEO ID DÒNG TỪ GIAO DIỆN APP ──
    if (Array.isArray(body.items) && body.items.length > 0) {
      let updatedCount = 0;
      const now = new Date();

      for (const raw of body.items.slice(0, 200)) {
        const id = String(raw?.id || "").trim();
        if (!id) continue;

        const existing = await db.hourlyServiceReport.findUnique({
          where: { id },
          select: { id: true, ownerId: true },
        });
        if (!existing) continue;
        if (!isAdmin && existing.ownerId !== session?.user?.id) continue;

        const actualVisits = Math.max(0, Math.round(Number(raw.actualVisits) || 0));
        const actualRevenue = Math.max(0, Math.round(Number(raw.actualRevenue) || 0));

        await db.hourlyServiceReport.update({
          where: { id },
          data: {
            actualVisits,
            actualRevenue,
            actualUpdatedAt: now,
          },
        });
        updatedCount++;
      }

      return NextResponse.json({
        success: true,
        updatedCount,
        message: `Đã lưu đối soát Khách đến & Doanh thu thực cho ${updatedCount} dòng.`,
      });
    }

    // ── CHẾ ĐỘ 2: ĐỒNG BỘ 2 CHIỀU TỪ GOOGLE SHEET / CRM WEBHOOK ──
    if (Array.isArray(body.rows) && body.rows.length > 0) {
      const incoming = body.rows.slice(0, 300);
      const dates = Array.from(
        new Set(
          incoming
            .map((r: Record<string, unknown>) => String(r?.reportDate || "").trim())
            .filter((d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d))
        )
      ) as string[];

      if (dates.length === 0) {
        return NextResponse.json(
          { success: false, error: "Thiếu reportDate hợp lệ (YYYY-MM-DD) trong rows." },
          { status: 400 }
        );
      }

      const candidates = await db.hourlyServiceReport.findMany({
        where: {
          reportDate: { in: dates },
          ...(isAdmin ? {} : { ownerId: session?.user?.id }),
        },
        select: {
          id: true,
          reportDate: true,
          timeSlot: true,
          staffLabel: true,
          serviceName: true,
        },
      });

      let updatedCount = 0;
      let unmatchedCount = 0;
      const now = new Date();

      for (const raw of incoming) {
        const reportDate = String(raw?.reportDate || "").trim();
        const staffKey = normKey(String(raw?.staffLabel || ""));
        const serviceKey = normKey(String(raw?.serviceName || ""));
        const preferredSlot =
          raw?.timeSlot === "17h" || raw?.timeSlot === "24h" ? String(raw.timeSlot) : null;

        if (!reportDate || !serviceKey) {
          unmatchedCount++;
          continue;
        }

        const matched = candidates.filter((c) => {
          if (c.reportDate !== reportDate) return false;
          if (preferredSlot && c.timeSlot !== preferredSlot) return false;
          const cStaff = normKey(c.staffLabel);
          const cSvc = normKey(c.serviceName);
          const staffOk =
            !staffKey ||
            (cStaff.length > 0 &&
              (cStaff === staffKey || cStaff.includes(staffKey) || staffKey.includes(cStaff)));
          const svcOk =
            cSvc.length > 0 &&
            (cSvc === serviceKey || cSvc.includes(serviceKey) || serviceKey.includes(cSvc));
          return staffOk && svcOk;
        });

        if (matched.length === 0) {
          unmatchedCount++;
          continue;
        }

        const actualVisits = Math.max(0, Math.round(Number(raw.actualVisits) || 0));
        const actualRevenue = Math.max(0, Math.round(Number(raw.actualRevenue) || 0));

        // Nếu không truyền timeSlot, ưu tiên cập nhật mốc 24h (chốt ngày), fallback mốc đầu tiên khớp
        const target =
          (!preferredSlot ? matched.find((m) => m.timeSlot === "24h") : null) || matched[0];

        await db.hourlyServiceReport.update({
          where: { id: target.id },
          data: {
            actualVisits,
            actualRevenue,
            actualUpdatedAt: now,
          },
        });
        updatedCount++;
      }

      return NextResponse.json({
        success: true,
        updatedCount,
        unmatchedCount,
        message: `Đồng bộ 2 chiều thành công ${updatedCount} dòng (không khớp: ${unmatchedCount}).`,
      });
    }

    return NextResponse.json(
      { success: false, error: "Payload phải chứa mảng items hoặc rows." },
      { status: 400 }
    );
  } catch (error) {
    console.error("[Sheet Actuals POST] Lỗi:", error);
    return NextResponse.json(
      { success: false, error: "Không thể cập nhật số liệu đối soát thực tế." },
      { status: 500 }
    );
  }
}
