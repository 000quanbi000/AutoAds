import { NextResponse } from "next/server";
import { runScheduledSheetReports, type SheetTimeSlot } from "@/lib/sheet-report";
import { auth } from "@/lib/auth";
import { verifyCronSecret } from "@/lib/api-auth";

export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const authorizedByCron = verifyCronSecret(request);
    if (!authorizedByCron) {
      const session = await auth();
      if (!session?.user || session.user.role !== "ADMIN") {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    const { searchParams } = new URL(request.url);
    const slotParam = searchParams.get("slot");
    const timeSlot: SheetTimeSlot = slotParam === "24h" ? "24h" : "17h";
    const dateYmd = searchParams.get("date") || undefined;

    const result = await runScheduledSheetReports(timeSlot, dateYmd);
    return NextResponse.json(result);
  } catch (error) {
    console.error("[Cron Sheet Report] Lỗi:", error);
    return NextResponse.json(
      { success: false, error: "Lỗi chạy lịch đẩy báo cáo Google Sheet." },
      { status: 500 }
    );
  }
}
