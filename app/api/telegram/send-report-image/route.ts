import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireEditor, isAdminRole } from "@/lib/api-auth";
import { sendExecutiveReportImageToTelegram } from "@/lib/telegram";
import type { ReportImageServiceRow, ReportImageStaffBlock } from "@/lib/report-image";

export const maxDuration = 60;

function fmtDmy(ymd: string): string {
  const m = ymd.match(/^(\d{4})-0?(\d{1,2})-0?(\d{1,2})$/);
  if (!m) return ymd;
  return `${String(parseInt(m[3], 10)).padStart(2, "0")}/${String(
    parseInt(m[2], 10)
  ).padStart(2, "0")}/${m[1]}`;
}

export async function POST(request: Request) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const body = await request.json().catch(() => ({}));
    const timeSlot: "17h" | "24h" = body.timeSlot === "24h" ? "24h" : "17h";
    const sinceYmd = String(body.sinceYmd || "").trim();
    const untilYmd = String(body.untilYmd || "").trim();
    const branch = String(body.branch || "all");

    const isAdmin = isAdminRole(session.user.role);
    const where: Record<string, unknown> = {
      timeSlot,
      ...(isAdmin ? {} : { ownerId: session.user.id }),
    };

    if (branch !== "all") {
      where.branch = branch;
    }

    if (sinceYmd || untilYmd) {
      const dateFilter: Record<string, string> = {};
      if (/^\d{4}-\d{2}-\d{2}$/.test(sinceYmd)) dateFilter.gte = sinceYmd;
      if (/^\d{4}-\d{2}-\d{2}$/.test(untilYmd)) dateFilter.lte = untilYmd;
      if (Object.keys(dateFilter).length > 0) where.reportDate = dateFilter;
    }

    const entries = await db.hourlyServiceReport.findMany({
      where,
      include: { owner: { select: { name: true } } },
    });

    if (entries.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: `Chưa có dữ liệu chốt mốc ${timeSlot} trong khoảng ngày đã chọn để tạo ảnh gửi Telegram.`,
        },
        { status: 400 }
      );
    }

    const svcMap = new Map<string, ReportImageServiceRow>();
    const staffMap = new Map<string, Map<string, ReportImageServiceRow>>();

    for (const e of entries) {
      const svcName = e.serviceName || "Khác";
      const staffName = e.staffLabel || e.owner?.name || "Chưa gắn tên";

      const curSvc = svcMap.get(svcName) || {
        serviceName: svcName,
        msg: 0,
        spend: 0,
        purchases: 0,
      };
      curSvc.msg += e.msg || 0;
      curSvc.spend += e.spend || 0;
      curSvc.purchases += e.purchases || 0;
      svcMap.set(svcName, curSvc);

      let stSvcMap = staffMap.get(staffName);
      if (!stSvcMap) {
        stSvcMap = new Map<string, ReportImageServiceRow>();
        staffMap.set(staffName, stSvcMap);
      }
      const curStSvc = stSvcMap.get(svcName) || {
        serviceName: svcName,
        msg: 0,
        spend: 0,
        purchases: 0,
      };
      curStSvc.msg += e.msg || 0;
      curStSvc.spend += e.spend || 0;
      curStSvc.purchases += e.purchases || 0;
      stSvcMap.set(svcName, curStSvc);
    }

    const totalByService = Array.from(svcMap.values()).sort((a, b) => b.spend - a.spend);
    const grandTotal = totalByService.reduce(
      (acc, r) => ({
        msg: acc.msg + r.msg,
        spend: acc.spend + r.spend,
        purchases: acc.purchases + r.purchases,
      }),
      { msg: 0, spend: 0, purchases: 0 }
    );

    const staffBlocks: ReportImageStaffBlock[] = Array.from(staffMap.entries())
      .map(([staffName, sMap]) => {
        const rows = Array.from(sMap.values()).sort((a, b) => b.spend - a.spend);
        return {
          staffName,
          rows,
          totalMsg: rows.reduce((s, r) => s + r.msg, 0),
          totalSpend: rows.reduce((s, r) => s + r.spend, 0),
          totalPurchases: rows.reduce((s, r) => s + r.purchases, 0),
        };
      })
      .sort((a, b) => b.totalSpend - a.totalSpend);

    const branchLabel =
      branch === "HN" ? "Hà Nội" : branch === "HCM" ? "TP.HCM" : "Toàn hệ thống";
    const rangeLabel =
      sinceYmd && untilYmd
        ? sinceYmd === untilYmd
          ? `Ngày ${fmtDmy(sinceYmd)}`
          : `Từ ${fmtDmy(sinceYmd)} đến ${fmtDmy(untilYmd)}`
        : "Báo cáo tổng hợp";

    const res = await sendExecutiveReportImageToTelegram({
      timeSlot,
      title: `BÁO CÁO KÊNH FACEBOOK — ${branchLabel.toUpperCase()}`,
      subtitle: `${rangeLabel} • Mốc ${timeSlot === "17h" ? "17h (17:00)" : "24h (00:05 hôm sau)"}`,
      branchLabel,
      totalByService,
      grandTotal,
      staffBlocks,
      ownerId: isAdmin ? undefined : session.user.id,
    });

    if (res.sent === 0) {
      return NextResponse.json(
        { ok: false, error: res.error || "Không gửi được ảnh tới Telegram." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      message: `Đã gửi ảnh báo cáo khung giờ ${timeSlot} (${rangeLabel}) về Telegram thành công!`,
    });
  } catch (error) {
    console.error("[Send Telegram Report Image] Lỗi:", error);
    return NextResponse.json(
      { ok: false, error: "Lỗi máy chủ khi tạo và gửi ảnh báo cáo Telegram." },
      { status: 500 }
    );
  }
}
