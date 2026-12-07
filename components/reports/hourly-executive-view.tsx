"use client";

import { useMemo, useState } from "react";
import { Printer, Download, BarChart2, Users, Send, Loader2, CheckCircle2, AlertTriangle } from "lucide-react";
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
  owner?: { name: string | null } | null;
}

interface ServiceAgg {
  serviceName: string;
  msg: number;
  spend: number;
  purchases: number;
}

interface StaffBlock {
  staffName: string;
  rows: ServiceAgg[];
  totalMsg: number;
  totalSpend: number;
  totalPurchases: number;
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
}: {
  entries: HourlySummaryEntry[];
  selectedSlot: "17h" | "24h";
  onChangeSlot: (slot: "17h" | "24h") => void;
  branchCode: string;
  branchLabel: string;
  sinceYmd: string;
  untilYmd: string;
}) {
  const [sendingTg, setSendingTg] = useState(false);
  const [tgNotice, setTgNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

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
      };
      curSvc.msg += e.msg || 0;
      curSvc.spend += e.spend || 0;
      curSvc.purchases += e.purchases || 0;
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

    const staffBlocks: StaffBlock[] = Array.from(staffMap.entries())
      .map(([staffName, sMap]) => {
        const rows = Array.from(sMap.values()).sort((a, b) => b.spend - a.spend);
        const totalMsg = rows.reduce((s, r) => s + r.msg, 0);
        const totalSpend = rows.reduce((s, r) => s + r.spend, 0);
        const totalPurchases = rows.reduce((s, r) => s + r.purchases, 0);
        return { staffName, rows, totalMsg, totalSpend, totalPurchases };
      })
      .sort((a, b) => b.totalSpend - a.totalSpend);

    return { totalByService, grandTotal, staffBlocks };
  }, [slotEntries]);

  function handleExportSummaryCsv() {
    const lines: string[][] = [
      [`BÁO CÁO TỔNG HỢP KHUNG GIỜ ${selectedSlot.toUpperCase()} (${formatDmy(sinceYmd)} -> ${formatDmy(untilYmd)}) - ${branchLabel}`],
      [],
      ["1. BÁO CÁO CHI TIẾT KÊNH FACEBOOK (TỔNG)"],
      ["Dịch vụ", "MSG", "Chi phí", "Chi phí/MSG", "BĐTT", "Chi phí/BĐTT", "% CĐ (BĐTT/MSG)"],
      ...totalByService.map((r) => [
        r.serviceName,
        String(r.msg),
        String(Math.round(r.spend)),
        r.msg > 0 ? String(Math.round(r.spend / r.msg)) : "0",
        String(r.purchases),
        r.purchases > 0 ? String(Math.round(r.spend / r.purchases)) : "0",
        formatPct(r.purchases, r.msg),
      ]),
      [
        "TỔNG",
        String(grandTotal.msg),
        String(Math.round(grandTotal.spend)),
        grandTotal.msg > 0 ? String(Math.round(grandTotal.spend / grandTotal.msg)) : "0",
        String(grandTotal.purchases),
        grandTotal.purchases > 0 ? String(Math.round(grandTotal.spend / grandTotal.purchases)) : "0",
        formatPct(grandTotal.purchases, grandTotal.msg),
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
          {/* ── PHẦN 1: BÁO CÁO CHI TIẾT KÊNH FACEBOOK (TỔNG THEO DỊCH VỤ) ── */}
          <div className="rounded-2xl border border-slate-800 bg-[#1e293b]/60 p-5 shadow-xl">
            <h4 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-emerald-300">
              <BarChart2 className="h-4 w-4" />
              1. Báo cáo chi tiết kênh Facebook ({branchLabel} — Mốc {selectedSlot})
            </h4>

            <div className="overflow-x-auto rounded-xl border border-slate-700/80 bg-slate-950/70">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="bg-emerald-700/85 text-white">
                  <tr>
                    <th className="px-3.5 py-2.5 font-bold uppercase">{branchLabel}</th>
                    <th className="px-3 py-2.5 text-right font-bold">MSG</th>
                    <th className="px-3 py-2.5 text-right font-bold">Chi phí (đ)</th>
                    <th className="px-3 py-2.5 text-right font-bold">Chi phí/MSG</th>
                    <th className="px-3 py-2.5 text-right font-bold">BĐTT</th>
                    <th className="px-3 py-2.5 text-right font-bold">Chi phí/BĐTT</th>
                    <th className="px-3 py-2.5 text-right font-bold">% CĐ (BĐTT/MSG)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {totalByService.map((row) => {
                    const cpMsg = row.msg > 0 ? row.spend / row.msg : 0;
                    const cpBuy = row.purchases > 0 ? row.spend / row.purchases : 0;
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
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
