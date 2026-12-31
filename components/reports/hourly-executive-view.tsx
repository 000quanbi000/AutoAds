"use client";

import { useMemo, useState } from "react";
import {
  Printer,
  Download,
  BarChart2,
  Users,
  Send,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Banknote,
  Save,
  X,
  Code2,
} from "lucide-react";
import { cn } from "@/lib/utils";

export interface HourlySummaryEntry {
  id: string;
  reportDate: string;
  timeSlot: string;
  branch?: string;
  serviceName: string;
  staffLabel: string;
  msg: number;
  spend: number;
  purchases: number;
  actualVisits?: number;
  actualRevenue?: number;
  owner?: { name: string | null } | null;
}

interface ServiceAgg {
  serviceName: string;
  msg: number;
  spend: number;
  purchases: number;
  actualVisits: number;
  actualRevenue: number;
}

interface StaffBlock {
  staffName: string;
  rows: ServiceAgg[];
  totalMsg: number;
  totalSpend: number;
  totalPurchases: number;
  totalVisits: number;
  totalRevenue: number;
}

const STAFF_HEADER_COLORS = [
  "bg-emerald-700/90 text-white",
  "bg-blue-700/90 text-white",
  "bg-amber-700/90 text-white",
  "bg-purple-700/90 text-white",
  "bg-rose-700/90 text-white",
  "bg-cyan-700/90 text-white",
  "bg-indigo-700/90 text-white",
];

function formatVnd(n: number): string {
  return Math.round(n || 0).toLocaleString("vi-VN");
}

function formatPct(purchases: number, msg: number): string {
  if (!msg || msg <= 0) return "0,00%";
  return ((purchases / msg) * 100).toFixed(2).replace(".", ",") + "%";
}

function formatDmy(ymd: string): string {
  const m = ymd.match(/^(\d{4})-0?(\d{1,2})-0?(\d{1,2})$/);
  if (!m) return ymd;
  return `${String(parseInt(m[3], 10)).padStart(2, "0")}/${String(
    parseInt(m[2], 10)
  ).padStart(2, "0")}/${m[1]}`;
}

export default function HourlyExecutiveView({
  entries,
  selectedSlot,
  onChangeSlot,
  branchCode,
  branchLabel,
  sinceYmd,
  untilYmd,
  onActualsSaved,
}: {
  entries: HourlySummaryEntry[];
  selectedSlot: "17h" | "24h";
  onChangeSlot: (slot: "17h" | "24h") => void;
  branchCode: string;
  branchLabel: string;
  sinceYmd: string;
  untilYmd: string;
  onActualsSaved?: () => void;
}) {
  const [sendingTg, setSendingTg] = useState(false);
  const [tgNotice, setTgNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Modal đối soát Khách đến viện & Doanh thu thực
  const [actualModalOpen, setActualModalOpen] = useState(false);
  const [actualModalTab, setActualModalTab] = useState<"manual" | "byId">("manual");
  const [savingActuals, setSavingActuals] = useState(false);
  const [showWebhookHelp, setShowWebhookHelp] = useState(false);
  const [draftActuals, setDraftActuals] = useState<
    Record<string, { visits: string; revenue: string }>
  >({});
  // Tab chia doanh thu tự động theo 4 số cuối ID Ads hoặc Ad ID
  const [bulkIdDate, setBulkIdDate] = useState(untilYmd);
  const [bulkIdMode, setBulkIdMode] = useState<"set" | "add">("add");
  const [bulkIdText, setBulkIdText] = useState("");
  const [bulkResult, setBulkResult] = useState<
    Array<{ inputId: string; staff: string; service: string; visits: number; revenue: number; matched: boolean }>
  >([]);

  function openActualsModal() {
    const init: Record<string, { visits: string; revenue: string }> = {};
    for (const e of slotEntries) {
      init[e.id] = {
        visits: String(e.actualVisits || 0),
        revenue: String(Math.round(e.actualRevenue || 0)),
      };
    }
    setDraftActuals(init);
    setBulkIdDate(untilYmd);
    setBulkResult([]);
    setActualModalOpen(true);
  }

  async function handleSaveByIdAds() {
    const lines = bulkIdText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const rows = lines.map((line) => {
      const parts = line.split(/[,\t|;]+/).map((p) => p.trim());
      const rawId = (parts[0] || "").replace(/^act_/i, "");
      const isAdId = /^\d{10,}$/.test(rawId);
      // Hỗ trợ 2 kiểu nhập nhanh:
      // Kiểu 1 (4 cột): 0397, Mũi, 2, 35000000  (ID Ads, Dịch vụ, Khách đến, Doanh thu)
      // Kiểu 2 (3 cột): 1202123456789, 1, 25000000 (Ad ID -> Meta API tự tìm dịch vụ, Khách đến, Doanh thu)
      let serviceName = "";
      let visits = 1;
      let revenue = 0;

      if (parts.length >= 4) {
        serviceName = parts[1];
        visits = Number(parts[2].replace(/[^\d]/g, "")) || 0;
        revenue = Number(parts[3].replace(/[^\d]/g, "")) || 0;
      } else if (parts.length === 3) {
        if (/^\d+$/.test(parts[1].replace(/[.,]/g, ""))) {
          visits = Number(parts[1].replace(/[^\d]/g, "")) || 0;
          revenue = Number(parts[2].replace(/[^\d]/g, "")) || 0;
        } else {
          serviceName = parts[1];
          revenue = Number(parts[2].replace(/[^\d]/g, "")) || 0;
        }
      } else if (parts.length === 2) {
        revenue = Number(parts[1].replace(/[^\d]/g, "")) || 0;
      }

      return {
        reportDate: bulkIdDate || untilYmd,
        timeSlot: selectedSlot,
        ...(isAdId ? { adId: rawId } : { adAccountSuffix: rawId }),
        ...(serviceName ? { serviceName } : {}),
        actualVisits: visits,
        actualRevenue: revenue,
      };
    });

    setSavingActuals(true);
    setBulkResult([]);
    try {
      const res = await fetch("/api/sheet-reports/actuals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: bulkIdMode, rows }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.success) {
        setTgNotice({ type: "error", text: d.error || "Không thể chia doanh thu theo ID Ads." });
      } else {
        setBulkResult(Array.isArray(d.resolvedDetails) ? d.resolvedDetails : []);
        setTgNotice({ type: "success", text: d.message || "Đã chia doanh thu theo ID Ads!" });
        onActualsSaved?.();
      }
    } catch {
      setTgNotice({ type: "error", text: "Lỗi kết nối khi truy tìm ID Ads." });
    } finally {
      setSavingActuals(false);
    }
  }

  async function handleSaveActuals() {
    setSavingActuals(true);
    setTgNotice(null);
    try {
      const origMap = new Map(slotEntries.map((e) => [e.id, e]));
      const items = Object.entries(draftActuals)
        .map(([id, val]) => ({
          id,
          actualVisits: Math.max(0, Math.round(Number(val.visits) || 0)),
          actualRevenue: Math.max(0, Math.round(Number(val.revenue) || 0)),
        }))
        .filter((item) => {
          const orig = origMap.get(item.id);
          if (!orig) return true;
          return (
            item.actualVisits !== (orig.actualVisits || 0) ||
            item.actualRevenue !== Math.round(orig.actualRevenue || 0)
          );
        });

      if (items.length === 0) {
        setActualModalOpen(false);
        setSavingActuals(false);
        return;
      }
      const res = await fetch("/api/sheet-reports/actuals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.success) {
        setTgNotice({ type: "error", text: d.error || "Không thể lưu số liệu đối soát." });
      } else {
        setActualModalOpen(false);
        setTgNotice({
          type: "success",
          text: d.message || "Đã cập nhật Khách đến & Doanh thu thực!",
        });
        onActualsSaved?.();
      }
    } catch {
      setTgNotice({ type: "error", text: "Lỗi kết nối khi lưu số liệu đối soát." });
    } finally {
      setSavingActuals(false);
    }
  }

  async function handleSendImageToTelegram() {
    setSendingTg(true);
    setTgNotice(null);
    try {
      const res = await fetch("/api/telegram/send-report-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          timeSlot: selectedSlot,
          sinceYmd,
          untilYmd,
          branch: branchCode,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setTgNotice({ type: "error", text: data.error || "Không gửi được ảnh về Telegram." });
      } else {
        setTgNotice({ type: "success", text: data.message || "Đã gửi ảnh báo cáo về Telegram!" });
      }
    } catch {
      setTgNotice({ type: "error", text: "Lỗi kết nối khi gửi ảnh báo cáo về Telegram." });
    } finally {
      setSendingTg(false);
    }
  }
  // Chỉ lấy đúng khung giờ đang chọn (17h HOẶC 24h) để không bao giờ cộng đúp 17h + 24h trong cùng 1 ngày
  const slotEntries = useMemo(
    () => entries.filter((e) => e.timeSlot === selectedSlot),
    [entries, selectedSlot]
  );

  // 1. Tổng hợp toàn kênh Facebook theo từng Dịch vụ
  const { totalByService, grandTotal, staffBlocks } = useMemo(() => {
    const svcMap = new Map<string, ServiceAgg>();
    const staffMap = new Map<string, Map<string, ServiceAgg>>();

    for (const e of slotEntries) {
      const svcName = e.serviceName || "Khác";
      const staffName = e.staffLabel || e.owner?.name || "Chưa gắn tên";

      const curSvc = svcMap.get(svcName) || {
        serviceName: svcName,
        msg: 0,
        spend: 0,
        purchases: 0,
        actualVisits: 0,
        actualRevenue: 0,
      };
      curSvc.msg += e.msg || 0;
      curSvc.spend += e.spend || 0;
      curSvc.purchases += e.purchases || 0;
      curSvc.actualVisits += e.actualVisits || 0;
      curSvc.actualRevenue += e.actualRevenue || 0;
      svcMap.set(svcName, curSvc);

      let stSvcMap = staffMap.get(staffName);
      if (!stSvcMap) {
        stSvcMap = new Map<string, ServiceAgg>();
        staffMap.set(staffName, stSvcMap);
      }
      const curStSvc = stSvcMap.get(svcName) || {
        serviceName: svcName,
        msg: 0,
        spend: 0,
        purchases: 0,
        actualVisits: 0,
        actualRevenue: 0,
      };
      curStSvc.msg += e.msg || 0;
      curStSvc.spend += e.spend || 0;
      curStSvc.purchases += e.purchases || 0;
      curStSvc.actualVisits += e.actualVisits || 0;
      curStSvc.actualRevenue += e.actualRevenue || 0;
      stSvcMap.set(svcName, curStSvc);
    }

    const totalByService = Array.from(svcMap.values()).sort((a, b) => b.spend - a.spend);
    const grandTotal = totalByService.reduce(
      (acc, r) => ({
        msg: acc.msg + r.msg,
        spend: acc.spend + r.spend,
        purchases: acc.purchases + r.purchases,
        actualVisits: acc.actualVisits + r.actualVisits,
        actualRevenue: acc.actualRevenue + r.actualRevenue,
      }),
      { msg: 0, spend: 0, purchases: 0, actualVisits: 0, actualRevenue: 0 }
    );

    const staffBlocks: StaffBlock[] = Array.from(staffMap.entries())
      .map(([staffName, sMap]) => {
        const rows = Array.from(sMap.values()).sort((a, b) => b.spend - a.spend);
        const totalMsg = rows.reduce((s, r) => s + r.msg, 0);
        const totalSpend = rows.reduce((s, r) => s + r.spend, 0);
        const totalPurchases = rows.reduce((s, r) => s + r.purchases, 0);
        const totalVisits = rows.reduce((s, r) => s + r.actualVisits, 0);
        const totalRevenue = rows.reduce((s, r) => s + r.actualRevenue, 0);
        return { staffName, rows, totalMsg, totalSpend, totalPurchases, totalVisits, totalRevenue };
      })
      .sort((a, b) => b.totalSpend - a.totalSpend);

    return { totalByService, grandTotal, staffBlocks };
  }, [slotEntries]);

  function handleExportSummaryCsv() {
    const lines: string[][] = [
      [`BÁO CÁO TỔNG HỢP KHUNG GIỜ ${selectedSlot.toUpperCase()} (${formatDmy(sinceYmd)} -> ${formatDmy(untilYmd)}) - ${branchLabel}`],
      [],
      ["1. BÁO CÁO CHI TIẾT KÊNH FACEBOOK (TỔNG)"],
      ["Dịch vụ", "MSG", "Chi phí", "Chi phí/MSG", "BĐTT", "Chi phí/BĐTT", "% CĐ (BĐTT/MSG)", "Khách đến", "Doanh thu thực", "ROAS thực"],
      ...totalByService.map((r) => [
        r.serviceName,
        String(r.msg),
        String(Math.round(r.spend)),
        r.msg > 0 ? String(Math.round(r.spend / r.msg)) : "0",
        String(r.purchases),
        r.purchases > 0 ? String(Math.round(r.spend / r.purchases)) : "0",
        formatPct(r.purchases, r.msg),
        String(r.actualVisits),
        String(Math.round(r.actualRevenue)),
        r.spend > 0 && r.actualRevenue > 0 ? (r.actualRevenue / r.spend).toFixed(2) + "x" : "0",
      ]),
      [
        "TỔNG",
        String(grandTotal.msg),
        String(Math.round(grandTotal.spend)),
        grandTotal.msg > 0 ? String(Math.round(grandTotal.spend / grandTotal.msg)) : "0",
        String(grandTotal.purchases),
        grandTotal.purchases > 0 ? String(Math.round(grandTotal.spend / grandTotal.purchases)) : "0",
        formatPct(grandTotal.purchases, grandTotal.msg),
        String(grandTotal.actualVisits),
        String(Math.round(grandTotal.actualRevenue)),
        grandTotal.spend > 0 && grandTotal.actualRevenue > 0
          ? (grandTotal.actualRevenue / grandTotal.spend).toFixed(2) + "x"
          : "0",
      ],
      [],
      ["2. BÁO CÁO CHI TIẾT TỪNG NHÂN VIÊN"],
    ];

    for (const st of staffBlocks) {
      lines.push([`Nhân viên: ${st.staffName}`]);
      lines.push(["Dịch vụ", "MSG", "Chi phí", "BĐTT", "Chi phí/MSG", "Chi phí/BĐTT", "% CĐ (BĐTT/MSG)"]);
      for (const r of st.rows) {
        lines.push([
          r.serviceName,
          String(r.msg),
          String(Math.round(r.spend)),
          String(r.purchases),
          r.msg > 0 ? String(Math.round(r.spend / r.msg)) : "0",
          r.purchases > 0 ? String(Math.round(r.spend / r.purchases)) : "0",
          formatPct(r.purchases, r.msg),
        ]);
      }
      lines.push([
        "TỔNG",
        String(st.totalMsg),
        String(Math.round(st.totalSpend)),
        String(st.totalPurchases),
        st.totalMsg > 0 ? String(Math.round(st.totalSpend / st.totalMsg)) : "0",
        st.totalPurchases > 0 ? String(Math.round(st.totalSpend / st.totalPurchases)) : "0",
        formatPct(st.totalPurchases, st.totalMsg),
      ]);
      lines.push([]);
    }

    const csv =
      "\uFEFF" +
      lines
        .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
        .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bao-cao-tong-hop-${selectedSlot}-${sinceYmd}-den-${untilYmd}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {/* Thanh tiêu đề & chọn mốc khung giờ 17h / 24h */}
      <div className="flex flex-col gap-3 rounded-2xl border border-emerald-800/50 bg-emerald-950/20 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-bold text-white">
            BÁO CÁO TỔNG HỢP THEO KHUNG GIỜ —{" "}
            <span className="text-emerald-400">{branchLabel.toUpperCase()}</span>
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            Từ <strong className="text-slate-200">{formatDmy(sinceYmd)}</strong> đến{" "}
            <strong className="text-slate-200">{formatDmy(untilYmd)}</strong> • Chỉ tính dữ liệu chốt đúng mốc{" "}
            <strong className="text-white">{selectedSlot === "17h" ? "17h (17:00)" : "24h (00:05 hôm sau)"}</strong> (không cộng trùng 2 mốc).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <div className="inline-flex rounded-xl border border-slate-700 bg-slate-950 p-1">
            {(["17h", "24h"] as const).map((slot) => (
              <button
                key={slot}
                type="button"
                onClick={() => onChangeSlot(slot)}
                className={cn(
                  "rounded-lg px-3.5 py-1.5 text-xs font-bold transition",
                  selectedSlot === slot
                    ? slot === "17h"
                      ? "bg-emerald-600 text-white shadow"
                      : "bg-blue-600 text-white shadow"
                    : "text-slate-400 hover:text-white"
                )}
              >
                Mốc {slot}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={openActualsModal}
            disabled={slotEntries.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white shadow-lg shadow-amber-900/30 transition hover:bg-amber-500 disabled:opacity-50 cursor-pointer"
          >
            <Banknote className="h-3.5 w-3.5" />
            Nhập Khách đến / Doanh thu
          </button>

          <button
            type="button"
            onClick={handleSendImageToTelegram}
            disabled={sendingTg || totalByService.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-bold text-white shadow-lg shadow-sky-900/30 transition hover:bg-sky-500 disabled:opacity-50"
          >
            {sendingTg ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            Gửi ảnh về Telegram
          </button>

          <button
            type="button"
            onClick={handleExportSummaryCsv}
            disabled={totalByService.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 text-emerald-400" />
            Xuất Excel
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5 text-blue-400" />
            In / PDF
          </button>
        </div>
      </div>

      {tgNotice && (
        <div
          className={cn(
            "flex items-start gap-2 rounded-xl border px-4 py-2.5 text-xs print:hidden",
            tgNotice.type === "success"
              ? "border-emerald-800 bg-emerald-950/50 text-emerald-200"
              : "border-rose-800 bg-rose-950/50 text-rose-200"
          )}
        >
          {tgNotice.type === "success" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          )}
          <span>{tgNotice.text}</span>
        </div>
      )}

      {totalByService.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-[#1e293b]/50 py-14 text-center text-sm text-slate-400">
          Chưa có dữ liệu chốt khung giờ <strong className="text-white">{selectedSlot}</strong> trong khoảng ngày{" "}
          {formatDmy(sinceYmd)} → {formatDmy(untilYmd)}. Hãy bấm <strong>Chốt TẤT CẢ vào App</strong> ở thanh trên!
        </div>
      ) : (
        <>
          {/* ── THẺ KPI ĐỐI SOÁT DOANH THU THỰC & ROAS THỰC (HIỆN KHI ĐÃ NHẬP/ĐỒNG BỘ SALE) ── */}
          {(grandTotal.actualVisits > 0 || grandTotal.actualRevenue > 0) && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl border border-indigo-800/60 bg-indigo-950/30 p-3.5">
                <p className="text-[11px] font-semibold text-indigo-300">Khách đến viện (Thực tế)</p>
                <p className="mt-1 text-xl font-black text-white">
                  {grandTotal.actualVisits.toLocaleString("vi-VN")} <span className="text-xs font-normal text-slate-400">khách</span>
                </p>
              </div>
              <div className="rounded-xl border border-amber-800/60 bg-amber-950/30 p-3.5">
                <p className="text-[11px] font-semibold text-amber-300">Chi phí / Khách đến</p>
                <p className="mt-1 text-xl font-black text-amber-300">
                  {grandTotal.actualVisits > 0
                    ? `${formatVnd(grandTotal.spend / grandTotal.actualVisits)} đ`
                    : "—"}
                </p>
              </div>
              <div className="rounded-xl border border-emerald-800/60 bg-emerald-950/30 p-3.5">
                <p className="text-[11px] font-semibold text-emerald-300">Doanh thu chốt thực</p>
                <p className="mt-1 text-xl font-black text-emerald-400">
                  {formatVnd(grandTotal.actualRevenue)} đ
                </p>
              </div>
              <div className="rounded-xl border border-sky-800/60 bg-sky-950/30 p-3.5">
                <p className="text-[11px] font-semibold text-sky-300">ROAS thực (Doanh thu / Ads)</p>
                <p
                  className={cn(
                    "mt-1 text-xl font-black",
                    grandTotal.spend > 0 && grandTotal.actualRevenue / grandTotal.spend >= 4
                      ? "text-emerald-400"
                      : grandTotal.spend > 0 && grandTotal.actualRevenue / grandTotal.spend >= 2
                      ? "text-amber-300"
                      : "text-rose-400"
                  )}
                >
                  {grandTotal.spend > 0
                    ? `${(grandTotal.actualRevenue / grandTotal.spend).toFixed(2)}x`
                    : "—"}
                </p>
              </div>
            </div>
          )}

          {/* ── PHẦN 1: BÁO CÁO CHI TIẾT KÊNH FACEBOOK (TỔNG THEO DỊCH VỤ) ── */}
          <div className="rounded-2xl border border-slate-800 bg-[#1e293b]/60 p-5 shadow-xl">
            <h4 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-emerald-300">
              <BarChart2 className="h-4 w-4" />
              1. Báo cáo chi tiết kênh Facebook ({branchLabel} — Mốc {selectedSlot})
            </h4>

            <div className="overflow-x-auto rounded-xl border border-slate-700/80 bg-slate-950/70">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead className="bg-emerald-700/85 text-white">
                  <tr>
                    <th className="px-3.5 py-2.5 font-bold uppercase">{branchLabel}</th>
                    <th className="px-3 py-2.5 text-right font-bold">MSG</th>
                    <th className="px-3 py-2.5 text-right font-bold">Chi phí (đ)</th>
                    <th className="px-3 py-2.5 text-right font-bold">Chi phí/MSG</th>
                    <th className="px-3 py-2.5 text-right font-bold">BĐTT</th>
                    <th className="px-3 py-2.5 text-right font-bold">Chi phí/BĐTT</th>
                    <th className="px-3 py-2.5 text-right font-bold">% CĐ</th>
                    <th className="px-3 py-2.5 text-right font-bold bg-indigo-900/60">Khách đến</th>
                    <th className="px-3 py-2.5 text-right font-bold bg-indigo-900/60">Doanh thu thực</th>
                    <th className="px-3 py-2.5 text-right font-bold bg-indigo-900/60">ROAS thực</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {totalByService.map((row) => {
                    const cpMsg = row.msg > 0 ? row.spend / row.msg : 0;
                    const cpBuy = row.purchases > 0 ? row.spend / row.purchases : 0;
                    const realRoas = row.spend > 0 && row.actualRevenue > 0 ? row.actualRevenue / row.spend : 0;
                    return (
                      <tr key={row.serviceName} className="hover:bg-slate-900/70">
                        <td className="px-3.5 py-2.5 font-bold text-white uppercase">{row.serviceName}</td>
                        <td className="px-3 py-2.5 text-right font-semibold text-slate-200">
                          {row.msg.toLocaleString("vi-VN")}
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold text-white">
                          {formatVnd(row.spend)}
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-300">
                          {cpMsg > 0 ? formatVnd(cpMsg) : "0"}
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold text-emerald-400">
                          {row.purchases.toLocaleString("vi-VN")}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-amber-300">
                          {cpBuy > 0 ? formatVnd(cpBuy) : "0"}
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold text-rose-300">
                          {formatPct(row.purchases, row.msg)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold text-indigo-300">
                          {row.actualVisits > 0 ? row.actualVisits.toLocaleString("vi-VN") : "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold text-emerald-300">
                          {row.actualRevenue > 0 ? formatVnd(row.actualRevenue) : "—"}
                        </td>
                        <td
                          className={cn(
                            "px-3 py-2.5 text-right font-black",
                            realRoas >= 4
                              ? "text-emerald-400"
                              : realRoas >= 2
                              ? "text-amber-300"
                              : realRoas > 0
                              ? "text-rose-400"
                              : "text-slate-500"
                          )}
                        >
                          {realRoas > 0 ? `${realRoas.toFixed(2)}x` : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="border-t-2 border-emerald-600/60 bg-slate-900 font-black text-rose-300">
                  <tr>
                    <td className="px-3.5 py-3 uppercase">TỔNG</td>
                    <td className="px-3 py-3 text-right">{grandTotal.msg.toLocaleString("vi-VN")}</td>
                    <td className="px-3 py-3 text-right text-white">{formatVnd(grandTotal.spend)}</td>
                    <td className="px-3 py-3 text-right">
                      {grandTotal.msg > 0 ? formatVnd(grandTotal.spend / grandTotal.msg) : "0"}
                    </td>
                    <td className="px-3 py-3 text-right text-emerald-400">
                      {grandTotal.purchases.toLocaleString("vi-VN")}
                    </td>
                    <td className="px-3 py-3 text-right text-amber-300">
                      {grandTotal.purchases > 0 ? formatVnd(grandTotal.spend / grandTotal.purchases) : "0"}
                    </td>
                    <td className="px-3 py-3 text-right">
                      {formatPct(grandTotal.purchases, grandTotal.msg)}
                    </td>
                    <td className="px-3 py-3 text-right text-indigo-300">
                      {grandTotal.actualVisits > 0 ? grandTotal.actualVisits.toLocaleString("vi-VN") : "—"}
                    </td>
                    <td className="px-3 py-3 text-right text-emerald-400">
                      {grandTotal.actualRevenue > 0 ? formatVnd(grandTotal.actualRevenue) : "—"}
                    </td>
                    <td className="px-3 py-3 text-right text-sky-300">
                      {grandTotal.spend > 0 && grandTotal.actualRevenue > 0
                        ? `${(grandTotal.actualRevenue / grandTotal.spend).toFixed(2)}x`
                        : "—"}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* ── PHẦN 2: BÁO CÁO CHI TIẾT TỪNG NHÂN VIÊN (LƯỚI 2 CỘT) ── */}
          <div className="space-y-3">
            <h4 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-blue-300">
              <Users className="h-4 w-4" />
              2. Báo cáo chi tiết từng nhân viên ({staffBlocks.length} nhân sự — Mốc {selectedSlot})
            </h4>

            <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
              {staffBlocks.map((st, idx) => {
                const headerColor = STAFF_HEADER_COLORS[idx % STAFF_HEADER_COLORS.length];
                const totalCpMsg = st.totalMsg > 0 ? st.totalSpend / st.totalMsg : 0;
                const totalCpBuy = st.totalPurchases > 0 ? st.totalSpend / st.totalPurchases : 0;

                return (
                  <div
                    key={st.staffName}
                    className="overflow-hidden rounded-2xl border border-slate-800 bg-[#1e293b]/60 shadow-lg"
                  >
                    {/* Header tên nhân viên */}
                    <div className={cn("px-4 py-2 text-center text-sm font-black tracking-wide", headerColor)}>
                      {st.staffName}
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-emerald-800/70 text-[11px] text-white">
                          <tr>
                            <th className="px-3 py-2 font-bold">Dịch vụ</th>
                            <th className="px-2 py-2 text-right font-bold">MSG</th>
                            <th className="px-2 py-2 text-right font-bold">Chi phí</th>
                            <th className="px-2 py-2 text-right font-bold">BĐTT</th>
                            <th className="px-2 py-2 text-right font-bold">CP/MSG</th>
                            <th className="px-2 py-2 text-right font-bold">CP/BĐTT</th>
                            <th className="px-2.5 py-2 text-right font-bold">% CĐ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70 bg-slate-950/60">
                          {st.rows.map((r) => {
                            const cpMsg = r.msg > 0 ? r.spend / r.msg : 0;
                            const cpBuy = r.purchases > 0 ? r.spend / r.purchases : 0;
                            return (
                              <tr key={r.serviceName} className="hover:bg-slate-900/70">
                                <td className="px-3 py-2 font-bold text-white uppercase">{r.serviceName}</td>
                                <td className="px-2 py-2 text-right text-slate-200">{r.msg}</td>
                                <td className="px-2 py-2 text-right font-semibold text-white">
                                  {formatVnd(r.spend)}
                                </td>
                                <td className="px-2 py-2 text-right font-bold text-emerald-400">
                                  {r.purchases}
                                </td>
                                <td className="px-2 py-2 text-right text-slate-300">
                                  {cpMsg > 0 ? formatVnd(cpMsg) : "0"}
                                </td>
                                <td className="px-2 py-2 text-right text-amber-300">
                                  {cpBuy > 0 ? formatVnd(cpBuy) : "0"}
                                </td>
                                <td className="px-2.5 py-2 text-right font-semibold text-slate-200">
                                  {formatPct(r.purchases, r.msg)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot className="border-t-2 border-slate-700 bg-slate-900 font-black text-rose-300">
                          <tr>
                            <td className="px-3 py-2.5 uppercase">TỔNG</td>
                            <td className="px-2 py-2.5 text-right">{st.totalMsg}</td>
                            <td className="px-2 py-2.5 text-right text-white">{formatVnd(st.totalSpend)}</td>
                            <td className="px-2 py-2.5 text-right text-emerald-400">{st.totalPurchases}</td>
                            <td className="px-2 py-2.5 text-right">
                              {totalCpMsg > 0 ? formatVnd(totalCpMsg) : "0"}
                            </td>
                            <td className="px-2 py-2.5 text-right text-amber-300">
                              {totalCpBuy > 0 ? formatVnd(totalCpBuy) : "0"}
                            </td>
                            <td className="px-2.5 py-2.5 text-right">
                              {formatPct(st.totalPurchases, st.totalMsg)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                    {(st.totalVisits > 0 || st.totalRevenue > 0) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-indigo-950/30 px-4 py-2 text-[11px]">
                        <span className="text-indigo-200">
                          Khách đến: <strong className="text-white">{st.totalVisits}</strong>
                          {st.totalVisits > 0 && (
                            <span className="text-slate-400">
                              {" "}
                              ({formatVnd(st.totalSpend / st.totalVisits)} đ/khách)
                            </span>
                          )}
                        </span>
                        <span className="text-emerald-300 font-bold">
                          Doanh thu thực: {formatVnd(st.totalRevenue)} đ
                          {st.totalSpend > 0 && st.totalRevenue > 0 && (
                            <span className="ml-1.5 rounded bg-emerald-500/20 px-1.5 py-0.5 text-emerald-200">
                              ROAS {(st.totalRevenue / st.totalSpend).toFixed(2)}x
                            </span>
                          )}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* ── MODAL NHẬP ĐỐI SOÁT KHÁCH ĐẾN VIỆN & DOANH THU THỰC ── */}
      {actualModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm print:hidden"
          onClick={() => setActualModalOpen(false)}
        >
          <div
            className="w-full max-w-4xl max-h-[88vh] overflow-hidden rounded-2xl border border-slate-700 bg-[#0f172a] shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Banknote className="h-4 w-4 text-amber-400" />
                  Đối soát Khách đến viện &amp; Doanh thu chốt thực (Mốc {selectedSlot})
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Nhập số khách đến &amp; doanh thu thực tế (VNĐ) theo từng dòng — dữ liệu được giữ nguyên ngay cả khi quét lại Facebook Ads.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActualModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-4">
              {/* Chuyển đổi 2 chế độ nhập */}
              <div className="inline-flex rounded-xl border border-slate-700 bg-slate-950 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setActualModalTab("manual")}
                  className={cn(
                    "rounded-lg px-3.5 py-1.5 font-bold transition cursor-pointer",
                    actualModalTab === "manual"
                      ? "bg-emerald-600 text-white"
                      : "text-slate-400 hover:text-white"
                  )}
                >
                  Điền từng dòng
                </button>
                <button
                  type="button"
                  onClick={() => setActualModalTab("byId")}
                  className={cn(
                    "rounded-lg px-3.5 py-1.5 font-bold transition cursor-pointer",
                    actualModalTab === "byId"
                      ? "bg-indigo-600 text-white"
                      : "text-slate-400 hover:text-white"
                  )}
                >
                  Chia tự động theo ID Ads (4 số cuối / Ad ID)
                </button>
              </div>

              {actualModalTab === "byId" ? (
                <div className="space-y-3 rounded-xl border border-indigo-800/60 bg-indigo-950/20 p-4 text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    <div>
                      <label className="block text-[10px] font-semibold uppercase text-slate-400 mb-1">
                        Ngày ghi nhận
                      </label>
                      <input
                        type="date"
                        value={bulkIdDate}
                        onChange={(e) => setBulkIdDate(e.target.value)}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white [color-scheme:dark]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold uppercase text-slate-400 mb-1">
                        Chế độ cập nhật
                      </label>
                      <select
                        value={bulkIdMode}
                        onChange={(e) => setBulkIdMode(e.target.value as "set" | "add")}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
                      >
                        <option value="add">Cộng dồn thêm vào số cũ</option>
                        <option value="set">Ghi đè thay thế số cũ</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-indigo-200 mb-1">
                      Dán danh sách mỗi dòng 1 bản ghi: <code className="text-amber-300">4 số cuối ID Ads, Dịch vụ, Khách đến, Doanh thu</code> (hoặc <code className="text-emerald-300">Ad ID Facebook, Khách đến, Doanh thu</code> để gọi Meta API tự tìm nhân sự &amp; dịch vụ)
                    </label>
                    <textarea
                      rows={5}
                      value={bulkIdText}
                      onChange={(e) => setBulkIdText(e.target.value)}
                      placeholder={"0397, Mũi, 2, 35000000\n0501, Ngực, 1, 65000000\n120212345678901234, 1, 25000000"}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  {bulkResult.length > 0 && (
                    <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 space-y-1 text-[11px]">
                      <p className="font-bold text-slate-200 mb-1">Kết quả truy tìm &amp; chia doanh thu:</p>
                      {bulkResult.map((r, i) => (
                        <div key={i} className="flex items-center justify-between gap-2">
                          <span className={r.matched ? "text-emerald-300" : "text-rose-400"}>
                            {r.matched ? "✅" : "❌"} ID <strong>{r.inputId}</strong> →{" "}
                            <strong>{r.staff}</strong> ({r.service})
                          </span>
                          <span className="text-slate-300">
                            {r.visits} khách · {formatVnd(r.revenue)} đ
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/70">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead className="border-b border-slate-800 bg-slate-900 text-[11px] uppercase text-slate-300">
                    <tr>
                      <th className="px-3 py-2.5">Ngày</th>
                      <th className="px-3 py-2.5">Nhân sự</th>
                      <th className="px-3 py-2.5">Dịch vụ</th>
                      <th className="px-3 py-2.5 text-right">Chi phí Ads</th>
                      <th className="px-3 py-2.5 text-right">BĐTT</th>
                      <th className="px-3 py-2.5 text-right w-28">Khách đến</th>
                      <th className="px-3 py-2.5 text-right w-40">Doanh thu thực (đ)</th>
                      <th className="px-3 py-2.5 text-right">ROAS thực</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {slotEntries.map((e) => {
                      const d = draftActuals[e.id] || { visits: "0", revenue: "0" };
                      const revNum = Number(d.revenue) || 0;
                      const roas = e.spend > 0 && revNum > 0 ? revNum / e.spend : 0;
                      return (
                        <tr key={e.id} className="hover:bg-slate-900/60">
                          <td className="px-3 py-2 text-slate-300 whitespace-nowrap">
                            {formatDmy(e.reportDate)}
                          </td>
                          <td className="px-3 py-2 font-semibold text-white whitespace-nowrap">
                            {e.staffLabel || e.owner?.name || "—"}
                          </td>
                          <td className="px-3 py-2 font-bold text-emerald-300 uppercase">
                            {e.serviceName}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold text-slate-200 whitespace-nowrap">
                            {formatVnd(e.spend)}
                          </td>
                          <td className="px-3 py-2 text-right text-emerald-400 font-bold">
                            {e.purchases}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <input
                              type="number"
                              min={0}
                              value={d.visits}
                              onChange={(ev) =>
                                setDraftActuals((prev) => ({
                                  ...prev,
                                  [e.id]: { ...d, visits: ev.target.value },
                                }))
                              }
                              className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-right font-bold text-indigo-300 focus:border-indigo-500 focus:outline-none"
                            />
                          </td>
                          <td className="px-3 py-2 text-right">
                            <input
                              type="number"
                              min={0}
                              step={100000}
                              value={d.revenue}
                              onChange={(ev) =>
                                setDraftActuals((prev) => ({
                                  ...prev,
                                  [e.id]: { ...d, revenue: ev.target.value },
                                }))
                              }
                              className="w-36 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-right font-bold text-emerald-300 focus:border-emerald-500 focus:outline-none"
                            />
                          </td>
                          <td className="px-3 py-2 text-right font-black text-sky-300 whitespace-nowrap">
                            {roas > 0 ? `${roas.toFixed(2)}x` : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              )}

              {/* Hướng dẫn đồng bộ tự động 2 chiều từ Google Sheet Chốt Sale / CRM */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
                <button
                  type="button"
                  onClick={() => setShowWebhookHelp((v) => !v)}
                  className="flex items-center gap-1.5 font-semibold text-indigo-300 hover:text-indigo-200 cursor-pointer"
                >
                  <Code2 className="h-3.5 w-3.5" />
                  {showWebhookHelp
                    ? "Ẩn hướng dẫn đồng bộ tự động 2 chiều từ Google Sheet / CRM"
                    : "Xem API đồng bộ tự động 2 chiều từ Google Sheet Chốt Sale / CRM"}
                </button>
                {showWebhookHelp && (
                  <div className="mt-2.5 space-y-2 text-[11px] text-slate-300">
                    <p>
                      Gửi <code className="text-emerald-300">POST /api/sheet-reports/actuals</code> kèm header{" "}
                      <code className="text-amber-300">Authorization: Bearer &lt;CRON_SECRET&gt;</code>:
                    </p>
                    <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 p-2.5 text-[10px] text-slate-200">
{`{
  "rows": [
    {
      "reportDate": "${untilYmd}",
      "staffLabel": "Quân",
      "serviceName": "Mũi",
      "actualVisits": 3,
      "actualRevenue": 45000000
    }
  ]
}`}
                    </pre>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-800 px-5 py-3.5">
              <button
                type="button"
                onClick={() => setActualModalOpen(false)}
                className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={savingActuals}
                onClick={actualModalTab === "byId" ? handleSaveByIdAds : handleSaveActuals}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-emerald-900/30 hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
              >
                {savingActuals ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                {actualModalTab === "byId"
                  ? "Truy tìm ID Ads & Chia doanh thu"
                  : "Lưu đối soát & Tính ROAS thực"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
