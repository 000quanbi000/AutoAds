import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireEditor, isAdminRole } from "@/lib/api-auth";
import {
  pushSheetReportForConfig,
  pushSheetReportForOwner,
  runScheduledSheetReports,
  type SheetTimeSlot,
} from "@/lib/sheet-report";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const body = await request.json().catch(() => ({}));
    const isAdmin = isAdminRole(session.user.role);

    const timeSlot: SheetTimeSlot = body.timeSlot === "24h" ? "24h" : "17h";
    const dateYmd = typeof body.dateYmd === "string" ? body.dateYmd : undefined;
    const syncFromFacebook = body.syncFromFacebook !== false;
    const dryRun = Boolean(body.dryRun);
    const pushToSheet = body.pushToSheet !== false;
    const runAll = Boolean(body.runAll);

    // Chế độ 1-Click: Chốt & Đẩy TẤT CẢ hồ sơ nhân sự đang bật (chỉ quét Facebook 1 lần duy nhất!)
    if (runAll) {
      const sendTelegram = body.sendTelegram !== false;
      const batchRes = await runScheduledSheetReports(timeSlot, dateYmd, {
        ownerId: isAdmin ? undefined : session.user.id,
        pushToSheet,
        syncFromFacebook,
        sendTelegram,
      });
      return NextResponse.json({
        ok: batchRes.failed === 0 && batchRes.totalConfigs > 0,
        runAll: true,
        ...batchRes,
      });
    }

    const configId = typeof body.configId === "string" ? body.configId : undefined;
    if (configId) {
      const cfg = await db.sheetReportConfig.findUnique({ where: { id: configId } });
      if (!cfg) {
        return NextResponse.json(
          { ok: false, error: "Không tìm thấy hồ sơ nhân sự này." },
          { status: 404 }
        );
      }
      if (!isAdmin && cfg.ownerId !== session.user.id) {
        return NextResponse.json(
          { ok: false, error: "Không có quyền chạy hồ sơ này." },
          { status: 403 }
        );
      }
      const result = await pushSheetReportForConfig({
        configId,
        timeSlot,
        dateYmd,
        syncFromFacebook,
        dryRun,
        pushToSheet,
      });
      return NextResponse.json(result, { status: result.ok ? 200 : 400 });
    }

    const targetOwnerId =
      isAdmin && body.ownerId ? String(body.ownerId) : session.user.id;
    const result = await pushSheetReportForOwner({
      ownerId: targetOwnerId,
      timeSlot,
      dateYmd,
      syncFromFacebook,
      dryRun,
      pushToSheet,
    });

    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch (error) {
    console.error("[Sheet Push] Lỗi:", error);
    return NextResponse.json(
      { ok: false, error: "Không thể chốt / đẩy báo cáo." },
      { status: 500 }
    );
  }
}
