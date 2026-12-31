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

function classifyEntryBranch(branch?: string | null, staffLabel?: string | null): "HN" | "HCM" | "OTHER" {
  const b = (branch || "").toUpperCase();
  if (b === "HN") return "HN";
  if (b === "HCM" || b === "TC2") return "HCM";

  const norm = String(staffLabel || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (norm.includes("tc2") || norm.includes("hcm") || norm.includes("sg") || norm.includes("sai gon")) {
    return "HCM";
  }
  if (norm.includes("hn") || norm.includes("ha noi")) {
    return "HN";
  }
  return "OTHER";
}

function aggregateEntriesForImage(
  entries: Array<{
    serviceName: string;
    staffLabel: string;
    msg: number;
    spend: number;
    purchases: number;
    owner?: { name: string | null } | null;
  }>
) {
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

  const totalByService = Array.from(svcMap.values())
    .filter((r) => r.spend > 0 || r.msg > 0 || r.purchases > 0)
    .sort((a, b) => b.spend - a.spend);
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
      const rows = Array.from(sMap.values())
        .filter((r) => r.spend > 0 || r.msg > 0 || r.purchases > 0)
        .sort((a, b) => b.spend - a.spend);
      return {
        staffName,
        rows,
        totalMsg: rows.reduce((s, r) => s + r.msg, 0),
        totalSpend: rows.reduce((s, r) => s + r.spend, 0),
        totalPurchases: rows.reduce((s, r) => s + r.purchases, 0),
      };
    })
    .filter((st) => st.rows.length > 0)
    .sort((a, b) => b.totalSpend - a.totalSpend);

  return { totalByService, grandTotal, staffBlocks };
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

    type ImageSourceEntry = {
      reportDate: string;
      timeSlot: string;
      branch: string;
      serviceName: string;
      staffLabel: string;
      msg: number;
      spend: number;
      purchases: number;
      owner?: { name: string | null } | null;
    };

    let entries: ImageSourceEntry[] = [];

    // Ưu tiên dùng đúng dữ liệu đang hiển thị trên màn hình (kể cả báo cáo Live Meta nhiều ngày!)
    if (Array.isArray(body.entries) && body.entries.length > 0) {
      entries = body.entries.slice(0, 2000).map((e: Record<string, unknown>) => ({
        reportDate: String(e?.reportDate || untilYmd || ""),
        timeSlot: String(e?.timeSlot || timeSlot),
        branch: String(e?.branch || "ALL"),
        serviceName: String(e?.serviceName || "Khác"),
        staffLabel: String(e?.staffLabel || "Chưa gắn tên"),
        msg: Number(e?.msg) || 0,
        spend: Number(e?.spend) || 0,
        purchases: Number(e?.purchases) || 0,
      }));
    } else {
      const where: Record<string, unknown> = {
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

      const rawDbEntries = await db.hourlyServiceReport.findMany({
        where,
        include: { owner: { select: { name: true } } },
      });

      // Tự động khử trùng lặp 17h & 24h theo từng (ngày, nhân sự, dịch vụ) — ưu tiên 24h giống giao diện Web
      const dedup = new Map<string, ImageSourceEntry>();
      for (const e of rawDbEntries) {
        const key = `${e.reportDate}||${(e.staffLabel || "").trim().toLowerCase()}||${(e.serviceName || "").trim().toLowerCase()}`;
        const existing = dedup.get(key);
        if (!existing || (existing.timeSlot !== "24h" && e.timeSlot === "24h")) {
          dedup.set(key, {
            reportDate: e.reportDate,
            timeSlot: e.timeSlot,
            branch: e.branch || "ALL",
            serviceName: e.serviceName,
            staffLabel: e.staffLabel,
            msg: e.msg,
            spend: e.spend,
            purchases: e.purchases,
            owner: e.owner,
          });
        }
      }
      entries = Array.from(dedup.values());
    }

    if (entries.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: `Chưa có dữ liệu trong khoảng ngày đã chọn để tạo ảnh gửi Telegram.`,
        },
        { status: 400 }
      );
    }

    const rangeLabel =
      sinceYmd && untilYmd
        ? sinceYmd === untilYmd
          ? `Ngày ${fmtDmy(sinceYmd)}`
          : `Từ ${fmtDmy(sinceYmd)} đến ${fmtDmy(untilYmd)}`
        : "Báo cáo tổng hợp";

    // Nếu đang chọn "Toàn hệ thống" -> tự động tách gửi 2 ảnh riêng: 1 ảnh HÀ NỘI, 1 ảnh TP.HCM!
    const groups: Array<{ label: string; rows: typeof entries }> = [];
    if (branch === "all") {
      const hnRows = entries.filter((e) => classifyEntryBranch(e.branch, e.staffLabel) === "HN");
      const hcmRows = entries.filter((e) => classifyEntryBranch(e.branch, e.staffLabel) === "HCM");
      const otherRows = entries.filter((e) => classifyEntryBranch(e.branch, e.staffLabel) === "OTHER");

      if (hnRows.length > 0) groups.push({ label: "Hà Nội", rows: hnRows });
      if (hcmRows.length > 0) groups.push({ label: "TP.HCM", rows: hcmRows });
      if (groups.length === 0 && otherRows.length > 0) {
        groups.push({ label: "Toàn hệ thống", rows: otherRows });
      } else if (otherRows.length > 0) {
        groups.push({ label: "Khác", rows: otherRows });
      }
    } else {
      const branchLabel = branch === "HN" ? "Hà Nội" : "TP.HCM";
      groups.push({ label: branchLabel, rows: entries });
    }

    const sentBranches: string[] = [];
    let lastError: string | undefined;

    for (const grp of groups) {
      const { totalByService, grandTotal, staffBlocks } = aggregateEntriesForImage(grp.rows);
      if (totalByService.length === 0) continue;

      const res = await sendExecutiveReportImageToTelegram({
        timeSlot,
        title: `BÁO CÁO KÊNH FACEBOOK — CƠ SỞ ${grp.label.toUpperCase()}`,
        subtitle: `${rangeLabel} • Mốc ${timeSlot === "17h" ? "17h (17:00)" : "24h (00:05 hôm sau)"}`,
        branchLabel: grp.label,
        totalByService,
        grandTotal,
        staffBlocks,
        ownerId: isAdmin ? undefined : session.user.id,
      });

      if (res.sent > 0) sentBranches.push(grp.label);
      else if (res.error) lastError = res.error;
    }

    if (sentBranches.length === 0) {
      return NextResponse.json(
        { ok: false, error: lastError || "Không gửi được ảnh tới Telegram." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      message: `Đã gửi ${sentBranches.length} ảnh báo cáo (${sentBranches.join(" & ")}) mốc ${timeSlot} về Telegram thành công!`,
    });
  } catch (error) {
    console.error("[Send Telegram Report Image] Lỗi:", error);
    return NextResponse.json(
      { ok: false, error: "Lỗi máy chủ khi tạo và gửi ảnh báo cáo Telegram." },
      { status: 500 }
    );
  }
}
