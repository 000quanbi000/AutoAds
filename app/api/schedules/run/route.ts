import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireEditor } from "@/lib/api-auth";
import { executeScheduleAction } from "@/lib/schedule-runner";

export async function POST(request: Request) {
  try {
    const { errorResponse } = await requireEditor();
    if (errorResponse) return errorResponse;

    const body = await request.json();
    const { id } = body;
    if (!id) {
      return NextResponse.json(
        { success: false, error: "Thiếu mã lịch trình" },
        { status: 400 }
      );
    }

    const schedule = await db.systemSchedule.findUnique({ where: { id } });
    if (!schedule) {
      return NextResponse.json(
        { success: false, error: "Không tìm thấy lịch trình" },
        { status: 404 }
      );
    }

    const result = await executeScheduleAction(schedule);
    return NextResponse.json({ success: true, ...result });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    console.error("Run schedule error:", error);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
