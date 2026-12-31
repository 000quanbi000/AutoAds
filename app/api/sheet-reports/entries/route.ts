import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, requireEditor, isAdminRole } from "@/lib/api-auth";

export async function GET(request: Request) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse || !session) return errorResponse!;

    const { searchParams } = new URL(request.url);
    const ownerIdParam = searchParams.get("ownerId");
    const timeSlotParam = searchParams.get("timeSlot");
    const sinceParam = searchParams.get("since");
    const untilParam = searchParams.get("until");
    const serviceParam = searchParams.get("service");

    const isAdmin = isAdminRole(session.user.role);

    const where: Record<string, unknown> = {};
    if (isAdmin) {
      if (ownerIdParam && ownerIdParam !== "all") {
        where.ownerId = ownerIdParam;
      }
    } else {
      where.ownerId = session.user.id;
    }

    if (timeSlotParam && (timeSlotParam === "17h" || timeSlotParam === "24h")) {
      where.timeSlot = timeSlotParam;
    }

    if (sinceParam || untilParam) {
      const dateFilter: Record<string, string> = {};
      if (sinceParam && /^\d{4}-\d{2}-\d{2}$/.test(sinceParam)) {
        dateFilter.gte = sinceParam;
      }
      if (untilParam && /^\d{4}-\d{2}-\d{2}$/.test(untilParam)) {
        dateFilter.lte = untilParam;
      }
      if (Object.keys(dateFilter).length > 0) {
        where.reportDate = dateFilter;
      }
    }

    if (serviceParam && serviceParam !== "all") {
      where.serviceName = serviceParam;
    }

    const entries = await db.hourlyServiceReport.findMany({
      where,
      include: {
        owner: { select: { id: true, name: true, email: true } },
      },
      orderBy: [
        { reportDate: "desc" },
        { timeSlot: "asc" },
        { serviceName: "asc" },
      ],
      take: 5000,
    });

    return NextResponse.json({ entries });
  } catch (error) {
    console.error("[Hourly Entries GET] Lỗi:", error);
    return NextResponse.json(
      { error: "Không thể tải bảng báo cáo khung giờ." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Thiếu ID dòng cần xóa." }, { status: 400 });
    }

    const existing = await db.hourlyServiceReport.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Không tìm thấy dòng báo cáo." }, { status: 404 });
    }

    if (!isAdminRole(session.user.role) && existing.ownerId !== session.user.id) {
      return NextResponse.json({ error: "Không có quyền xóa dòng này." }, { status: 403 });
    }

    await db.hourlyServiceReport.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[Hourly Entries DELETE] Lỗi:", error);
    return NextResponse.json(
      { error: "Không thể xóa dòng báo cáo." },
      { status: 500 }
    );
  }
}
