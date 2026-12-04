import { NextResponse } from "next/server";
import { requireEditor, isAdminRole } from "@/lib/api-auth";
import { pushSheetReportForOwner, type SheetTimeSlot } from "@/lib/sheet-report";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const body = await request.json().catch(() => ({}));
    const isAdmin = isAdminRole(session.user.role);
    const targetOwnerId =
      isAdmin && body.ownerId ? String(body.ownerId) : session.user.id;

    const timeSlot: SheetTimeSlot = body.timeSlot === "24h" ? "24h" : "17h";
    const dateYmd = typeof body.dateYmd === "string" ? body.dateYmd : undefined;
    const syncFromFacebook = body.syncFromFacebook !== false;
    const dryRun = Boolean(body.dryRun);
    const pushToSheet = body.pushToSheet !== false;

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
      { ok: false, error: "Không thể đẩy báo cáo lên Google Sheet." },
      { status: 500 }
    );
  }
}
