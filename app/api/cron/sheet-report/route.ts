import { NextResponse } from "next/server";
import { runScheduledSheetReports, type SheetTimeSlot } from "@/lib/sheet-report";
import { auth } from "@/lib/auth";

export const maxDuration = 60;

function isAuthorizedCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const authHeader = request.headers.get("authorization") || "";
  if (authHeader === `Bearer ${secret}`) return true;
  const { searchParams } = new URL(request.url);
  if (searchParams.get("secret") === secret) return true;
  return false;
}

export async function GET(request: Request) {
  try {
    const authorizedByCron = isAuthorizedCron(request);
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
