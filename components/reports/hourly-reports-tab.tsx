"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import {
  FileSpreadsheet,
  Sparkles,
  Save,
  Send,
  Plus,
  Trash2,
  Copy,
  Check,
  Loader2,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Users,
  Code2,
  ChevronDown,
  ChevronUp,
  Download,
  SlidersHorizontal,
  Database,
  RefreshCw,
} from "lucide-react";
import { GOOGLE_APPS_SCRIPT_CODE } from "@/lib/google-apps-script-template";
import { cn } from "@/lib/utils";

interface ServiceRow {
  serviceName: string;
  keywordsText: string;
}

interface StaffItem {
  id: string;
  name: string | null;
  email: string;
  role: string;
  sheetConfig: {
    enabled: boolean;
    sheetTabName: string;
    lastSyncedAt: string | null;
    lastSyncStatus: string | null;
  } | null;
}

interface HourlyEntry {
  id: string;
  ownerId: string;
  reportDate: string; // YYYY-MM-DD
  source: string;
  timeSlot: string; // "17h" | "24h"
  serviceName: string;
  staffLabel: string;
  msg: number;
  spend: number;
  purchases: number;
  matchedCampaigns: number;
  sheetSynced: boolean;
  sheetSyncedAt: string | null;
  sheetRowNum: number | null;
  sheetSyncNote: string | null;
  owner?: { id: string; name: string | null; email: string } | null;
}

interface PushResponseData {
  ok: boolean;
  sheetTabName: string;
  dateYmd: string;
  dateStr: string;
  timeSlot: "17h" | "24h";
  syncedAccounts: number;
  syncErrors: number;
  savedToAppCount?: number;
  sheetSkipped?: boolean;
  unmatchedCampaigns: Array<{ name: string; spend: number; msg: number; purchases: number }>;
  webhookResponse?: {
    ok: boolean;
    updatedCount?: number;
    appendedCount?: number;
    notFoundCount?: number;
    error?: string;
  };
  error?: string;
}

function getLocalVnDateYmd(offsetDays = 0): string {
  const now = new Date();
  const vnMs = now.getTime() + 7 * 60 * 60 * 1000 + offsetDays * 24 * 60 * 60 * 1000;
  const d = new Date(vnMs);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(
    d.getUTCDate()
  ).padStart(2, "0")}`;
}

function formatDmy(ymd: string): string {
  const m = ymd.match(/^(\d{4})-0?(\d{1,2})-0?(\d{1,2})$/);
  if (!m) return ymd;
  return `${parseInt(m[3], 10)}/${parseInt(m[2], 10)}/${m[1]}`;
}

function formatVnd(n: number): string {
  return Math.round(n || 0).toLocaleString("vi-VN") + " đ";
}

function getServiceBadgeClass(serviceName: string): string {
  const norm = serviceName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (norm.includes("nguc")) return "bg-rose-500/20 text-rose-300 border-rose-500/30";
  if (norm.includes("mui")) return "bg-amber-500/20 text-amber-300 border-amber-500/30";
  if (norm.includes("mat") || norm.includes("mi")) return "bg-cyan-500/20 text-cyan-300 border-cyan-500/30";
  if (norm.includes("mo") || norm.includes("bung")) return "bg-purple-500/20 text-purple-300 border-purple-500/30";
  return "bg-indigo-500/20 text-indigo-300 border-indigo-500/30";
}

export default function HourlyReportsTab() {
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [loadingEntries, setLoadingEntries] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [staffList, setStaffList] = useState<StaffItem[]>([]);
  const [selectedOwnerId, setSelectedOwnerId] = useState<string>("");

  // Entries table & filters
  const [entries, setEntries] = useState<HourlyEntry[]>([]);
  const [filterOwner, setFilterOwner] = useState<string>("all");
  const [filterSlot, setFilterSlot] = useState<string>("all");
  const [filterService, setFilterService] = useState<string>("all");
  const [filterSince, setFilterSince] = useState<string>(() => getLocalVnDateYmd(-14));
  const [filterUntil, setFilterUntil] = useState<string>(() => getLocalVnDateYmd(0));

  // Config panel states
  const [showConfigPanel, setShowConfigPanel] = useState(false);
  const [showScriptGuide, setShowScriptGuide] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);

  const [enabled, setEnabled] = useState(true);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [sheetTabName, setSheetTabName] = useState("HÀ NỘI");
  const [staffLabel, setStaffLabel] = useState("");
  const [sourceLabel, setSourceLabel] = useState("Facebook");
  const [appendIfMissing, setAppendIfMissing] = useState(false);
  const [services, setServices] = useState<ServiceRow[]>([
    { serviceName: "Ngực", keywordsText: "nguc, nang nguc, sa tre" },
    { serviceName: "Mũi", keywordsText: "mui, nang mui, cau truc" },
  ]);

  // Action states
  const [saving, setSaving] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [unmatchedSuggestNames, setUnmatchedSuggestNames] = useState<string[]>([]);
  const [unmatchedFromRun, setUnmatchedFromRun] = useState<
    Array<{ name: string; spend: number; msg: number; purchases: number }>
  >([]);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Snapshot / Push bar states
  const [timeSlot, setTimeSlot] = useState<"17h" | "24h">("17h");
  const [dateYmd, setDateYmd] = useState<string>(() => getLocalVnDateYmd(0));
  const [runningSaveApp, setRunningSaveApp] = useState(false);
  const [runningPushSheet, setRunningPushSheet] = useState(false);

  const inputClass =
    "w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2 text-sm text-white placeholder:text-slate-500 transition focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20";

  const loadEntries = useCallback(async () => {
    setLoadingEntries(true);
    try {
      const params = new URLSearchParams();
      if (filterOwner && filterOwner !== "all") params.set("ownerId", filterOwner);
      if (filterSlot && filterSlot !== "all") params.set("timeSlot", filterSlot);
      if (filterSince) params.set("since", filterSince);
      if (filterUntil) params.set("until", filterUntil);
      const res = await fetch(`/api/sheet-reports/entries?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setEntries(Array.isArray(data.entries) ? data.entries : []);
      }
    } catch {
      // ignore transient error
    } finally {
      setLoadingEntries(false);
    }
  }, [filterOwner, filterSlot, filterSince, filterUntil]);

  const loadConfig = useCallback(async (ownerIdParam?: string) => {
    setLoadingConfig(true);
    setUnmatchedSuggestNames([]);
    try {
      const qs = ownerIdParam ? `?ownerId=${encodeURIComponent(ownerIdParam)}` : "";
      const res = await fetch(`/api/sheet-reports/config${qs}`);
      const data = await res.json();
      if (!res.ok) return;

      setIsAdmin(Boolean(data.isAdmin));
      setSelectedOwnerId(data.targetOwnerId || "");
      if (Array.isArray(data.staffList)) {
        setStaffList(data.staffList);
      }

      if (data.config) {
        setEnabled(data.config.enabled !== false);
        setWebhookUrl(data.config.webhookUrl || "");
        setWebhookSecret(data.config.webhookSecret || "");
        setSheetTabName(data.config.sheetTabName || "");
        setStaffLabel(data.config.staffLabel || "");
        setSourceLabel(data.config.sourceLabel || "Facebook");
        setAppendIfMissing(Boolean(data.config.appendIfMissing));
        const loadedServices: Array<{ serviceName: string; keywords: string[] }> =
          Array.isArray(data.config.services) ? data.config.services : [];
        setServices(
          loadedServices.length > 0
            ? loadedServices.map((s) => ({
                serviceName: s.serviceName,
                keywordsText: (s.keywords || []).join(", "),
              }))
            : [{ serviceName: "", keywordsText: "" }]
        );
      } else {
        const staffObj = Array.isArray(data.staffList)
          ? data.staffList.find((s: StaffItem) => s.id === data.targetOwnerId)
          : null;
        setEnabled(true);
        setSheetTabName(staffObj?.name || "HÀ NỘI");
        setStaffLabel(staffObj?.name?.split(" ").pop() || "");
        setSourceLabel("Facebook");
        setAppendIfMissing(false);
        setServices([
          { serviceName: "Ngực", keywordsText: "nguc, nang nguc" },
          { serviceName: "Mũi", keywordsText: "mui, nang mui" },
        ]);
        // Mở sẵn bảng cấu hình nếu nhân sự chưa cấu hình lần nào
        setShowConfigPanel(true);
      }
    } catch {
      // ignore
    } finally {
      setLoadingConfig(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    loadEntries();
  }, [loadEntries]);

  function handleSlotChange(nextSlot: "17h" | "24h") {
    setTimeSlot(nextSlot);
    setDateYmd(getLocalVnDateYmd(nextSlot === "24h" ? -1 : 0));
  }

  async function handleAutoSuggest() {
    setSuggesting(true);
    setNotice(null);
    try {
      const res = await fetch("/api/sheet-reports/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ownerId: selectedOwnerId || undefined }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setNotice({ type: "error", text: data.error || "Không quét được gợi ý từ khóa." });
        return;
      }
      const suggested: Array<{ serviceName: string; keywords: string[] }> =
        Array.isArray(data.suggested) ? data.suggested : [];
      setUnmatchedSuggestNames(
        Array.isArray(data.unmatchedCampaigns) ? data.unmatchedCampaigns : []
      );
      if (suggested.length === 0) {
        setNotice({
          type: "error",
          text: `Đã quét ${data.totalCampaignsScanned || 0} chiến dịch nhưng chưa nhận diện được dịch vụ mẫu. Hãy đồng bộ FB ở Tab Chi tiết trước hoặc tự thêm dịch vụ.`,
        });
        return;
      }

      setServices((prev) => {
        const map = new Map<string, ServiceRow>();
        for (const r of prev) {
          const k = r.serviceName.trim().toLowerCase();
          if (k) map.set(k, r);
        }
        for (const s of suggested) {
          const k = s.serviceName.trim().toLowerCase();
          const ex = map.get(k);
          if (ex) {
            const merged = Array.from(
              new Set([
                ...ex.keywordsText.split(",").map((x) => x.trim()).filter(Boolean),
                ...s.keywords,
              ])
            );
            map.set(k, { serviceName: ex.serviceName, keywordsText: merged.join(", ") });
          } else {
            map.set(k, { serviceName: s.serviceName, keywordsText: s.keywords.join(", ") });
          }
        }
        return Array.from(map.values());
      });
      setNotice({
        type: "success",
        text: `Đã tự quét ${data.totalCampaignsScanned} chiến dịch và gợi ý ${suggested.length} dịch vụ! Bấm "Lưu cấu hình" để áp dụng.`,
      });
    } catch {
      setNotice({ type: "error", text: "Lỗi kết nối khi quét gợi ý từ khóa." });
    } finally {
      setSuggesting(false);
    }
  }

  async function handleSaveConfig() {
    setSaving(true);
    setNotice(null);
    try {
      const cleanedServices = services
        .map((s) => ({
          serviceName: s.serviceName.trim(),
          keywords: s.keywordsText.split(",").map((k) => k.trim()).filter(Boolean),
        }))
        .filter((s) => s.serviceName.length > 0);

      const res = await fetch("/api/sheet-reports/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerId: selectedOwnerId || undefined,
          enabled,
          webhookUrl,
          webhookSecret,
          sheetTabName,
          staffLabel,
          sourceLabel,
          appendIfMissing,
          services: cleanedServices,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "error", text: data.error || "Lưu cấu hình thất bại." });
        return;
      }
      setNotice({
        type: "success",
        text: `Đã lưu cấu hình (${cleanedServices.length} dịch vụ). Bạn có thể bấm "Chốt & Lưu vào App" ngay bây giờ!`,
      });
      loadConfig(selectedOwnerId);
      loadEntries();
    } catch {
      setNotice({ type: "error", text: "Lỗi kết nối khi lưu cấu hình." });
    } finally {
      setSaving(false);
    }
  }

  async function handleRunSnapshot(pushToSheet: boolean) {
    if (pushToSheet) setRunningPushSheet(true);
    else setRunningSaveApp(true);
    setNotice(null);
    setUnmatchedFromRun([]);

    try {
      const res = await fetch("/api/sheet-reports/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerId: selectedOwnerId || undefined,
          timeSlot,
          dateYmd,
          syncFromFacebook: true,
          dryRun: false,
          pushToSheet,
        }),
      });
      const data: PushResponseData = await res.json();
      if (Array.isArray(data.unmatchedCampaigns)) {
        setUnmatchedFromRun(data.unmatchedCampaigns);
      }

      if (!res.ok || !data.ok) {
        setNotice({
          type: "error",
          text: data.error || "Không thể chốt số / đẩy báo cáo.",
        });
      } else if (data.sheetSkipped) {
        setNotice({
          type: "success",
          text: `Đã chốt số từ ${data.syncedAccounts} TKQC Facebook và lưu ${data.savedToAppCount || 0} dòng (${data.dateStr} - ${data.timeSlot}) vào bảng bên dưới!`,
        });
      } else {
        const wr = data.webhookResponse;
        setNotice({
          type: "success",
          text: `Đã lưu bảng trên App + đẩy sang Tab "${data.sheetTabName}" (${data.dateStr} - ${data.timeSlot}): cập nhật ${wr?.updatedCount || 0} dòng, thêm mới ${wr?.appendedCount || 0} dòng.`,
        });
      }

      // Tải lại bảng lịch sử ngay lập tức
      loadEntries();
    } catch {
      setNotice({ type: "error", text: "Lỗi kết nối khi chốt số báo cáo khung giờ." });
    } finally {
      setRunningSaveApp(false);
      setRunningPushSheet(false);
    }
  }

  async function handleDeleteEntry(id: string) {
    setEntries((prev) => prev.filter((e) => e.id !== id));
    try {
      await fetch(`/api/sheet-reports/entries?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
    } catch {
      loadEntries();
    }
  }

  async function handleCopyScript() {
    try {
      await navigator.clipboard.writeText(GOOGLE_APPS_SCRIPT_CODE);
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 2500);
    } catch {
      setNotice({ type: "error", text: "Trình duyệt chặn copy tự động, hãy bôi đen và copy thủ công." });
    }
  }

  // Unique service list for filter dropdown
  const uniqueServices = useMemo(
    () => Array.from(new Set(entries.map((e) => e.serviceName))).sort(),
    [entries]
  );

  const visibleEntries = useMemo(() => {
    return entries.filter((e) => {
      if (filterService !== "all" && e.serviceName !== filterService) return false;
      return true;
    });
  }, [entries, filterService]);

  const totals = useMemo(() => {
    const msg = visibleEntries.reduce((s, e) => s + (e.msg || 0), 0);
    const spend = visibleEntries.reduce((s, e) => s + (e.spend || 0), 0);
    const purchases = visibleEntries.reduce((s, e) => s + (e.purchases || 0), 0);
    return {
      msg,
      spend,
      purchases,
      cpMsg: msg > 0 ? spend / msg : 0,
      cpPurchase: purchases > 0 ? spend / purchases : 0,
    };
  }, [visibleEntries]);

  function handleExportCsv() {
    const headers = [
      "Ngày",
      "Nguồn",
      "Khung giờ",
      "Nội dung",
      "MSG",
      "Chi Phí",
      "CP/MSG",
      "Bắt đầu thanh toán",
      "CP/BĐTT",
      "TÊN NV",
      "Trạng thái Google Sheet",
    ];
    const rows = visibleEntries.map((e) => {
      const cpMsg = e.msg > 0 ? Math.round(e.spend / e.msg) : "";
      const cpBuy = e.purchases > 0 ? Math.round(e.spend / e.purchases) : "";
      return [
        formatDmy(e.reportDate),
        e.source,
        e.timeSlot,
        e.serviceName,
        e.msg,
        Math.round(e.spend),
        cpMsg,
        e.purchases,
        cpBuy,
        e.staffLabel || e.owner?.name || "",
        e.sheetSynced ? e.sheetSyncNote || "Đã đẩy" : "Chưa đẩy",
      ];
    });
    const csv =
      "\uFEFF" +
      [headers, ...rows]
        .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
        .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bao-cao-khung-gio-${filterSince}-den-${filterUntil}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5 text-slate-100">
      {/* Thanh thông tin lịch tự động + Nút mở Cấu hình */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-[#1e293b]/60 p-4 backdrop-blur-md lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-3 py-1.5 font-semibold text-emerald-300">
            <Clock className="h-3.5 w-3.5" />
            Mốc 17h: Tự chốt 17:00 hàng ngày
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/30 bg-blue-500/15 px-3 py-1.5 font-semibold text-blue-300">
            <Clock className="h-3.5 w-3.5" />
            Mốc 24h: Tự chốt 00:05 hôm sau (đủ 100% ngày cũ)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowConfigPanel((v) => !v)}
            className={cn(
              "inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition",
              showConfigPanel
                ? "border-blue-500 bg-blue-600 text-white"
                : "border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-600 hover:bg-slate-800"
            )}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Cấu hình Dịch vụ & Google Sheet
            {showConfigPanel ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={visibleEntries.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-800 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 text-emerald-400" />
            Xuất Excel (CSV)
          </button>
        </div>
      </div>

      {/* Thông báo */}
      {notice && (
        <div
          className={cn(
            "flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm leading-relaxed",
            notice.type === "success"
              ? "border-emerald-800 bg-emerald-950/50 text-emerald-200"
              : "border-rose-800 bg-rose-950/50 text-rose-200"
          )}
        >
          {notice.type === "success" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Thanh Chốt số thủ công / Điền bù ngày cũ / Đẩy sang Sheet */}
      <div className="rounded-2xl border border-slate-800 bg-[#1e293b]/60 p-4 backdrop-blur-md">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
          <div className="flex flex-wrap items-end gap-3">
            {isAdmin && staffList.length > 0 && (
              <div className="min-w-[180px]">
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Nhân sự chốt số
                </label>
                <select
                  value={selectedOwnerId}
                  onChange={(e) => loadConfig(e.target.value)}
                  className={cn(inputClass, "py-2")}
                >
                  {staffList.map((st) => (
                    <option key={st.id} value={st.id} className="bg-slate-900 text-white">
                      {st.name || st.email}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Khung giờ
              </label>
              <div className="inline-flex rounded-xl border border-slate-700 bg-slate-950 p-1">
                {(["17h", "24h"] as const).map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => handleSlotChange(slot)}
                    className={cn(
                      "rounded-lg px-4 py-1.5 text-xs font-bold transition",
                      timeSlot === slot
                        ? slot === "17h"
                          ? "bg-emerald-600 text-white shadow"
                          : "bg-blue-600 text-white shadow"
                        : "text-slate-400 hover:text-white"
                    )}
                  >
                    {slot}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Ngày chốt số
              </label>
              <input
                type="date"
                value={dateYmd}
                onChange={(e) => setDateYmd(e.target.value)}
                className={cn(inputClass, "w-40 py-2 [color-scheme:dark]")}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleRunSnapshot(false)}
              disabled={runningSaveApp || runningPushSheet}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-blue-900/30 transition hover:bg-blue-500 disabled:opacity-60"
            >
              {runningSaveApp ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Database className="h-4 w-4" />
              )}
              Chốt & Lưu vào bảng App
            </button>

            <button
              type="button"
              onClick={() => handleRunSnapshot(true)}
              disabled={runningSaveApp || runningPushSheet || !webhookUrl.trim()}
              title={
                !webhookUrl.trim()
                  ? "Mở phần Cấu hình để dán link Google Apps Script trước"
                  : "Chốt số từ Facebook, lưu vào App và điền thẳng sang Google Sheet"
              }
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-emerald-900/30 transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {runningPushSheet ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              Chốt & Đẩy Google Sheet
            </button>
          </div>
        </div>

        {unmatchedFromRun.length > 0 && (
          <div className="mt-3 rounded-xl border border-amber-800/60 bg-amber-950/40 p-3 text-xs">
            <p className="font-semibold text-amber-200">
              ⚠️ Có {unmatchedFromRun.length} chiến dịch có chi tiêu ngày {formatDmy(dateYmd)} nhưng chưa khớp từ khóa dịch vụ nào (hãy bổ sung trong Cấu hình):
            </p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {unmatchedFromRun.slice(0, 8).map((c, idx) => (
                <span
                  key={idx}
                  className="rounded-lg border border-amber-700/50 bg-amber-900/30 px-2.5 py-1 text-[11px] text-amber-200"
                >
                  {c.name} ({formatVnd(c.spend)})
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Panel Cấu hình Dịch vụ & Google Sheet (Thu gọn / Mở rộng) */}
      {showConfigPanel && (
        <div className="space-y-4 rounded-2xl border border-blue-900/50 bg-[#1e293b]/70 p-5 shadow-xl backdrop-blur-md">
          <div className="flex flex-col gap-3 border-b border-slate-800 pb-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-bold text-white">
                Cấu hình Dịch vụ / Từ khóa & Kết nối Google Sheet
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Mỗi nhân sự có danh sách dịch vụ & từ khóa riêng. Phần Google Sheet là tùy chọn — có thể dán sau bất cứ lúc nào.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowScriptGuide((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
            >
              <Code2 className="h-3.5 w-3.5" />
              Mã Google Apps Script
              {showScriptGuide ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>

          {showScriptGuide && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <ol className="list-decimal space-y-1 pl-5 text-xs text-slate-300">
                  <li>Mở Google Sheet → <strong className="text-white">Tiện ích mở rộng → Apps Script</strong> → dán mã bên dưới và lưu.</li>
                  <li>Bấm <strong className="text-white">Triển khai → Tùy chọn triển khai mới → Ứng dụng web</strong> (Thực thi: Tôi, Quyền truy cập: Bất kỳ ai).</li>
                  <li>Copy link <code className="text-emerald-300">https://script.google.com/macros/s/.../exec</code> dán vào ô Link Apps Script.</li>
                </ol>
                <button
                  type="button"
                  onClick={handleCopyScript}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  {copiedScript ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedScript ? "Đã copy!" : "Copy mã Script"}
                </button>
              </div>
              <pre className="mt-3 max-h-48 overflow-auto rounded-lg border border-slate-800 bg-black/50 p-3 text-[11px] text-slate-300">
                <code>{GOOGLE_APPS_SCRIPT_CODE}</code>
              </pre>
            </div>
          )}

          {isAdmin && staffList.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                <Users className="h-3.5 w-3.5 text-blue-400" />
                Nhân sự:
              </span>
              {staffList.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => loadConfig(st.id)}
                  className={cn(
                    "rounded-lg border px-3 py-1.5 text-xs font-semibold transition",
                    st.id === selectedOwnerId
                      ? "border-blue-500 bg-blue-600 text-white"
                      : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
                  )}
                >
                  {st.name || st.email}
                </button>
              ))}
            </div>
          )}

          {loadingConfig ? (
            <div className="flex items-center justify-center py-8 text-xs text-slate-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Đang tải cấu hình...
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Danh sách Dịch vụ & Từ khóa */}
              <div className="space-y-3 lg:col-span-7">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-300">
                    Danh sách Dịch vụ (Nội dung) & Từ khóa lọc tên chiến dịch
                  </span>
                  <button
                    type="button"
                    onClick={handleAutoSuggest}
                    disabled={suggesting}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/40 bg-purple-500/15 px-3 py-1.5 text-xs font-semibold text-purple-200 hover:bg-purple-500/25 disabled:opacity-60"
                  >
                    {suggesting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                    Tự quét & Tạo từ khóa
                  </button>
                </div>

                <div className="space-y-2">
                  {services.map((row, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/60 p-2"
                    >
                      <input
                        type="text"
                        value={row.serviceName}
                        onChange={(e) =>
                          setServices((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, serviceName: e.target.value } : r))
                          )
                        }
                        placeholder="Dịch vụ (VD: Ngực)"
                        className="col-span-4 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm font-semibold text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={row.keywordsText}
                        onChange={(e) =>
                          setServices((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, keywordsText: e.target.value } : r))
                          )
                        }
                        placeholder="Từ khóa cách nhau dấu phẩy (VD: nguc, nang nguc)"
                        className="col-span-7 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setServices((prev) => prev.filter((_, i) => i !== idx))}
                        className="col-span-1 flex justify-center rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>

                {unmatchedSuggestNames.length > 0 && (
                  <div className="rounded-xl border border-amber-800/60 bg-amber-950/30 p-3 text-xs text-amber-200">
                    <p className="font-semibold">Chiến dịch chưa nhận diện tự động ({unmatchedSuggestNames.length}):</p>
                    <ul className="mt-1 max-h-24 list-disc overflow-auto pl-4 text-amber-300/90">
                      {unmatchedSuggestNames.map((n, i) => (
                        <li key={i}>{n}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setServices((prev) => [...prev, { serviceName: "", keywordsText: "" }])}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Thêm dịch vụ
                </button>
              </div>

              {/* Cấu hình Google Sheet (Tùy chọn) */}
              <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/50 p-4 lg:col-span-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-300">
                    Tự động & Google Sheet (Tùy chọn)
                  </span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-emerald-300">
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) => setEnabled(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-600 bg-slate-950 text-emerald-500"
                    />
                    Tự chốt 17h & 00:05
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                      Tên ở cột TÊN NV
                    </label>
                    <input
                      type="text"
                      value={staffLabel}
                      onChange={(e) => setStaffLabel(e.target.value)}
                      placeholder="VD: Quân"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                      Tên Tab Sheet
                    </label>
                    <input
                      type="text"
                      value={sheetTabName}
                      onChange={(e) => setSheetTabName(e.target.value)}
                      placeholder="VD: HÀ NỘI"
                      className={inputClass}
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                    Link Apps Script Web App (để trống nếu chỉ lưu trên App)
                  </label>
                  <input
                    type="url"
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className={inputClass}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                      Nguồn
                    </label>
                    <input
                      type="text"
                      value={sourceLabel}
                      onChange={(e) => setSourceLabel(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                      Mã bảo mật (tùy chọn)
                    </label>
                    <input
                      type="password"
                      value={webhookSecret}
                      onChange={(e) => setWebhookSecret(e.target.value)}
                      placeholder="Không bắt buộc"
                      className={inputClass}
                    />
                  </div>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={appendIfMissing}
                    onChange={(e) => setAppendIfMissing(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-600 bg-slate-950 text-blue-500"
                  />
                  Tự thêm dòng mới trên Sheet nếu chưa tạo sẵn dòng ngày đó
                </label>

                <button
                  type="button"
                  onClick={handleSaveConfig}
                  disabled={saving}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-900/30 transition hover:bg-blue-500 disabled:opacity-60"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Lưu cấu hình nhân sự này
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* BẢNG BÁO CÁO KHUNG GIỜ CHÍNH NGAY TRÊN APP */}
      <div className="rounded-2xl border border-slate-800 bg-[#1e293b]/60 p-5 shadow-xl backdrop-blur-md">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <FileSpreadsheet className="h-5 w-5 text-emerald-400" />
              Bảng báo cáo khung giờ (17h / 24h)
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Lưu tự động theo từng ngày, nhân sự & dịch vụ — giống hệt mẫu Google Sheet công ty.
            </p>
          </div>

          {/* Bộ lọc bảng */}
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && staffList.length > 0 && (
              <select
                value={filterOwner}
                onChange={(e) => setFilterOwner(e.target.value)}
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-white focus:border-blue-500 focus:outline-none"
              >
                <option value="all">Tất cả nhân sự</option>
                {staffList.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name || st.email}
                  </option>
                ))}
              </select>
            )}

            <select
              value={filterSlot}
              onChange={(e) => setFilterSlot(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-white focus:border-blue-500 focus:outline-none"
            >
              <option value="all">Mọi khung giờ</option>
              <option value="17h">Khung 17h</option>
              <option value="24h">Khung 24h</option>
            </select>

            <select
              value={filterService}
              onChange={(e) => setFilterService(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-white focus:border-blue-500 focus:outline-none"
            >
              <option value="all">Mọi dịch vụ</option>
              {uniqueServices.map((sv) => (
                <option key={sv} value={sv}>
                  {sv}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={filterSince}
              onChange={(e) => setFilterSince(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white [color-scheme:dark]"
            />
            <span className="text-xs text-slate-500">→</span>
            <input
              type="date"
              value={filterUntil}
              onChange={(e) => setFilterUntil(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white [color-scheme:dark]"
            />

            <button
              type="button"
              onClick={loadEntries}
              title="Tải lại bảng"
              className="rounded-xl border border-slate-700 bg-slate-900 p-2 text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", loadingEntries && "animate-spin")} />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/60">
          <table className="w-full min-w-[920px] text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-900/90 text-[11px] uppercase tracking-wider text-slate-300">
              <tr>
                <th className="px-3 py-3 font-semibold">Ngày</th>
                <th className="px-3 py-3 font-semibold">Nguồn</th>
                <th className="px-3 py-3 font-semibold">Khung giờ</th>
                <th className="px-3 py-3 font-semibold">Nội dung</th>
                <th className="px-3 py-3 text-right font-semibold">MSG</th>
                <th className="px-3 py-3 text-right font-semibold">Chi Phí</th>
                <th className="px-3 py-3 text-right font-semibold">CP/MSG</th>
                <th className="px-3 py-3 text-right font-semibold" title="Tự động điền vào cột Lượt Mua trên Google Sheet">BĐTT</th>
                <th className="px-3 py-3 text-right font-semibold">CP/BĐTT</th>
                <th className="px-3 py-3 font-semibold">TÊN NV</th>
                <th className="px-3 py-3 text-right font-semibold">Google Sheet</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {loadingEntries ? (
                <tr>
                  <td colSpan={11} className="py-12 text-center text-slate-400">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-blue-400" />
                    Đang tải dữ liệu bảng báo cáo khung giờ...
                  </td>
                </tr>
              ) : visibleEntries.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-12 text-center text-slate-400">
                    <p className="font-medium text-slate-300">Chưa có dòng báo cáo khung giờ nào trong khoảng ngày này.</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Hãy kiểm tra danh sách Dịch vụ/Từ khóa trong nút <strong>Cấu hình</strong> rồi bấm <strong>&quot;Chốt &amp; Lưu vào bảng App&quot;</strong> ở thanh phía trên!
                    </p>
                  </td>
                </tr>
              ) : (
                visibleEntries.map((row) => {
                  const cpMsg = row.msg > 0 ? row.spend / row.msg : 0;
                  const cpBuy = row.purchases > 0 ? row.spend / row.purchases : 0;
                  return (
                    <tr key={row.id} className="transition hover:bg-slate-900/70">
                      <td className="px-3 py-2.5 font-semibold text-white">
                        {formatDmy(row.reportDate)}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[11px] font-medium text-slate-200">
                          {row.source}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={cn(
                            "inline-block rounded-md px-2.5 py-0.5 text-[11px] font-bold",
                            row.timeSlot === "17h"
                              ? "bg-emerald-600/80 text-white"
                              : "bg-blue-600/80 text-white"
                          )}
                        >
                          {row.timeSlot}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={cn(
                            "inline-block rounded-md border px-2.5 py-0.5 text-[11px] font-semibold",
                            getServiceBadgeClass(row.serviceName)
                          )}
                        >
                          {row.serviceName}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-slate-100">
                        {row.msg.toLocaleString("vi-VN")}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-white">
                        {formatVnd(row.spend)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-slate-300">
                        {cpMsg > 0 ? formatVnd(cpMsg) : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-emerald-400">
                        {row.purchases.toLocaleString("vi-VN")}
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium text-amber-300">
                        {cpBuy > 0 ? formatVnd(cpBuy) : "—"}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-slate-200">
                        {row.staffLabel || row.owner?.name || "—"}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {row.sheetSynced ? (
                            <span
                              className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300"
                              title={row.sheetSyncedAt ? `Đẩy lúc ${new Date(row.sheetSyncedAt).toLocaleString("vi-VN")}` : ""}
                            >
                              {row.sheetSyncNote || "Đã đẩy"}
                            </span>
                          ) : (
                            <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] text-slate-400">
                              Chưa đẩy
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteEntry(row.id)}
                            title="Xóa dòng này"
                            className="rounded p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {visibleEntries.length > 0 && (
              <tfoot className="border-t-2 border-slate-700 bg-slate-900/95 font-bold text-white">
                <tr>
                  <td colSpan={4} className="px-3 py-3 text-xs uppercase tracking-wide text-blue-300">
                    TỔNG CỘNG ({visibleEntries.length} dòng)
                  </td>
                  <td className="px-3 py-3 text-right">{totals.msg.toLocaleString("vi-VN")}</td>
                  <td className="px-3 py-3 text-right">{formatVnd(totals.spend)}</td>
                  <td className="px-3 py-3 text-right text-slate-300">
                    {totals.cpMsg > 0 ? formatVnd(totals.cpMsg) : "—"}
                  </td>
                  <td className="px-3 py-3 text-right text-emerald-400">
                    {totals.purchases.toLocaleString("vi-VN")}
                  </td>
                  <td className="px-3 py-3 text-right text-amber-300">
                    {totals.cpPurchase > 0 ? formatVnd(totals.cpPurchase) : "—"}
                  </td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
