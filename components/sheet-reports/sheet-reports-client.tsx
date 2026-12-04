"use client";

import { useState, useEffect, useCallback } from "react";
import {
  FileSpreadsheet,
  Sparkles,
  Save,
  Send,
  Eye,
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

interface PushItemPreview {
  serviceName: string;
  keywords: string[];
  msg: number;
  spend: number;
  purchases: number;
  matchedCampaignCount: number;
  matchedCampaignNames: string[];
}

interface PushResponseData {
  ok: boolean;
  sheetTabName: string;
  dateYmd: string;
  dateStr: string;
  timeSlot: "17h" | "24h";
  syncedAccounts: number;
  syncErrors: number;
  items: PushItemPreview[];
  unmatchedCampaigns: Array<{ name: string; spend: number; msg: number; purchases: number }>;
  webhookResponse?: {
    ok: boolean;
    updatedCount?: number;
    appendedCount?: number;
    notFoundCount?: number;
    error?: string;
    results?: Array<{ serviceName: string; status: string; row?: number; message?: string }>;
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

function formatVnd(n: number): string {
  return Math.round(n || 0).toLocaleString("vi-VN") + " đ";
}

export default function SheetReportsClient() {
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [staffList, setStaffList] = useState<StaffItem[]>([]);
  const [selectedOwnerId, setSelectedOwnerId] = useState<string>("");

  // Form config states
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
  const [lastSyncInfo, setLastSyncInfo] = useState<{
    at: string | null;
    status: string | null;
    message: string | null;
  } | null>(null);

  // Action states
  const [saving, setSaving] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [unmatchedSuggestNames, setUnmatchedSuggestNames] = useState<string[]>([]);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Apps Script modal/accordion
  const [showScriptGuide, setShowScriptGuide] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);

  // Manual preview / push states
  const [timeSlot, setTimeSlot] = useState<"17h" | "24h">("17h");
  const [dateYmd, setDateYmd] = useState<string>(() => getLocalVnDateYmd(0));
  const [runningPreview, setRunningPreview] = useState(false);
  const [runningPush, setRunningPush] = useState(false);
  const [pushResult, setPushResult] = useState<PushResponseData | null>(null);

  const loadConfig = useCallback(async (ownerIdParam?: string) => {
    setLoading(true);
    setNotice(null);
    setPushResult(null);
    setUnmatchedSuggestNames([]);
    try {
      const qs = ownerIdParam ? `?ownerId=${encodeURIComponent(ownerIdParam)}` : "";
      const res = await fetch(`/api/sheet-reports/config${qs}`);
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "error", text: data.error || "Không tải được cấu hình." });
        return;
      }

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
        setLastSyncInfo({
          at: data.config.lastSyncedAt || null,
          status: data.config.lastSyncStatus || null,
          message: data.config.lastSyncMessage || null,
        });
      } else {
        // Mặc định cho nhân sự chưa cấu hình
        const staffObj = Array.isArray(data.staffList)
          ? data.staffList.find((s: StaffItem) => s.id === data.targetOwnerId)
          : null;
        setEnabled(true);
        // Giữ nguyên webhookUrl hiện tại nếu Admin chuyển sang nhân sự khác dùng chung file Google Sheet
        setSheetTabName(staffObj?.name || "HÀ NỘI");
        setStaffLabel(staffObj?.name?.split(" ").pop() || "");
        setSourceLabel("Facebook");
        setAppendIfMissing(false);
        setServices([
          { serviceName: "Ngực", keywordsText: "nguc, nang nguc" },
          { serviceName: "Mũi", keywordsText: "mui, nang mui" },
        ]);
        setLastSyncInfo(null);
      }
    } catch {
      setNotice({ type: "error", text: "Lỗi kết nối khi tải cấu hình Google Sheet." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  function handleSlotChange(nextSlot: "17h" | "24h") {
    setTimeSlot(nextSlot);
    setDateYmd(getLocalVnDateYmd(nextSlot === "24h" ? -1 : 0));
  }

  function handleAddService() {
    setServices((prev) => [...prev, { serviceName: "", keywordsText: "" }]);
  }

  function handleRemoveService(index: number) {
    setServices((prev) => prev.filter((_, i) => i !== index));
  }

  function handleUpdateService(index: number, field: keyof ServiceRow, value: string) {
    setServices((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: value } : row))
    );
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

      const suggested: Array<{
        serviceName: string;
        keywords: string[];
        matchedCount: number;
      }> = Array.isArray(data.suggested) ? data.suggested : [];

      setUnmatchedSuggestNames(
        Array.isArray(data.unmatchedCampaigns) ? data.unmatchedCampaigns : []
      );

      if (suggested.length === 0) {
        setNotice({
          type: "error",
          text: `Đã quét ${data.totalCampaignsScanned || 0} chiến dịch nhưng chưa nhận diện được dịch vụ mẫu nào. Hãy bấm "Đồng bộ FB" ở trang Báo cáo trước hoặc tự thêm dịch vụ bên dưới.`,
        });
        return;
      }

      // Gộp các dịch vụ gợi ý vào danh sách hiện tại (không làm mất dịch vụ người dùng đã tự nhập)
      setServices((prev) => {
        const existingMap = new Map<string, ServiceRow>();
        for (const r of prev) {
          const key = r.serviceName.trim().toLowerCase();
          if (key) existingMap.set(key, r);
        }
        for (const s of suggested) {
          const key = s.serviceName.trim().toLowerCase();
          const existing = existingMap.get(key);
          if (existing) {
            const mergedKw = Array.from(
              new Set([
                ...existing.keywordsText
                  .split(",")
                  .map((k) => k.trim())
                  .filter(Boolean),
                ...s.keywords,
              ])
            );
            existingMap.set(key, {
              serviceName: existing.serviceName,
              keywordsText: mergedKw.join(", "),
            });
          } else {
            existingMap.set(key, {
              serviceName: s.serviceName,
              keywordsText: s.keywords.join(", "),
            });
          }
        }
        return Array.from(existingMap.values());
      });

      setNotice({
        type: "success",
        text: `Đã quét ${data.totalCampaignsScanned} chiến dịch và tự động tạo từ khóa cho ${suggested.length} dịch vụ! Hãy kiểm tra lại tên cột "Nội dung" rồi bấm Lưu cấu hình.`,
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
          keywords: s.keywordsText
            .split(",")
            .map((k) => k.trim())
            .filter(Boolean),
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
        text: `Đã lưu cấu hình tab "${sheetTabName}" (${cleanedServices.length} dịch vụ) thành công!`,
      });
      // Cập nhật lại badge danh sách nhân sự
      loadConfig(selectedOwnerId);
    } catch {
      setNotice({ type: "error", text: "Lỗi kết nối khi lưu cấu hình." });
    } finally {
      setSaving(false);
    }
  }

  async function handleRunPush(dryRun: boolean) {
    if (dryRun) setRunningPreview(true);
    else setRunningPush(true);
    setNotice(null);
    setPushResult(null);

    try {
      const res = await fetch("/api/sheet-reports/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerId: selectedOwnerId || undefined,
          timeSlot,
          dateYmd,
          syncFromFacebook: true,
          dryRun,
        }),
      });
      const data: PushResponseData = await res.json();
      setPushResult(data);

      if (!res.ok || !data.ok) {
        setNotice({
          type: "error",
          text: data.error || "Không thể tổng hợp / đẩy báo cáo sang Google Sheet.",
        });
      } else if (dryRun) {
        setNotice({
          type: "success",
          text: `Đã lấy số liệu trực tiếp từ ${data.syncedAccounts} TKQC Facebook cho ngày ${data.dateStr} (mốc ${data.timeSlot}). Kiểm tra bảng xem trước bên dưới rồi bấm "Đẩy sang Google Sheet ngay".`,
        });
      } else {
        const wr = data.webhookResponse;
        setNotice({
          type: "success",
          text: `Đã đẩy lên tab "${data.sheetTabName}" (${data.dateStr} - ${data.timeSlot}): cập nhật ${wr?.updatedCount || 0} dòng, thêm mới ${wr?.appendedCount || 0} dòng, không tìm thấy ${wr?.notFoundCount || 0} dòng.`,
        });
      }
    } catch {
      setNotice({ type: "error", text: "Lỗi kết nối khi đẩy báo cáo Google Sheet." });
    } finally {
      setRunningPreview(false);
      setRunningPush(false);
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

  const inputClass =
    "w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 transition focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20";

  return (
    <div className="space-y-6 pb-12 text-slate-100">
      {/* Header & Lịch chạy tự động */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold text-white">
            <FileSpreadsheet className="h-7 w-7 text-emerald-400" />
            Báo cáo tự động Google Sheet
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Tự động lọc chi tiêu, tin nhắn (MSG), lượt mua theo từng dịch vụ của mỗi nhân sự và điền thẳng vào đúng tab Google Sheet.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowScriptGuide((v) => !v)}
          className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
        >
          <Code2 className="h-4 w-4" />
          Mã Google Apps Script (Cài 1 lần)
          {showScriptGuide ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
      </div>

      {/* Banner lịch chạy tự động */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="flex items-start gap-3 rounded-2xl border border-emerald-800/50 bg-emerald-950/30 p-4">
          <div className="rounded-xl bg-emerald-600/90 p-2.5 text-white shadow-lg shadow-emerald-900/40">
            <Clock className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-emerald-200">Mốc 17h — Chạy tự động lúc 17:00 hàng ngày</p>
            <p className="mt-0.5 text-xs leading-relaxed text-emerald-300/80">
              Lấy số liệu <strong className="text-white">hôm nay</strong> từ Facebook Ads, lọc theo từ khóa dịch vụ và điền vào dòng khung giờ <strong className="text-white">17h</strong>.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3 rounded-2xl border border-blue-800/50 bg-blue-950/30 p-4">
          <div className="rounded-xl bg-blue-600/90 p-2.5 text-white shadow-lg shadow-blue-900/40">
            <Clock className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-blue-200">Mốc 24h — Chạy tự động lúc 00:05 ngày hôm sau</p>
            <p className="mt-0.5 text-xs leading-relaxed text-blue-300/80">
              Chốt trọn vẹn 100% số liệu <strong className="text-white">ngày hôm qua</strong> (không hụt phút cuối) và điền vào dòng khung giờ <strong className="text-white">24h</strong>.
            </p>
          </div>
        </div>
      </div>

      {/* Hướng dẫn & Copy mã Apps Script */}
      {showScriptGuide && (
        <div className="rounded-2xl border border-slate-800 bg-[#1e293b]/70 p-5 shadow-xl backdrop-blur-md">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-white">
                Hướng dẫn kết nối Google Sheet bằng Apps Script (Miễn phí 100%, cài 1 lần dùng chung mọi tab)
              </h2>
              <ol className="mt-2.5 list-decimal space-y-1.5 pl-5 text-sm text-slate-300">
                <li>
                  Mở file Google Sheet báo cáo của công ty → chọn{" "}
                  <strong className="text-white">Tiện ích mở rộng (Extensions) → Apps Script</strong>.
                </li>
                <li>
                  Xóa hết code mặc định, bấm nút <strong className="text-white">Copy mã Apps Script</strong> bên phải rồi dán vào và bấm lưu (Ctrl+S).
                </li>
                <li>
                  Bấm <strong className="text-white">Triển khai (Deploy) → Tùy chọn triển khai mới → Ứng dụng web (Web app)</strong>.
                </li>
                <li>
                  Chọn <em>Thực thi dưới dạng:</em> <strong className="text-white">Tôi (Me)</strong> và <em>Ai có quyền truy cập:</em>{" "}
                  <strong className="text-white">Bất kỳ ai (Anyone)</strong> → bấm Triển khai → Copy đường link{" "}
                  <code className="rounded bg-slate-900 px-1.5 py-0.5 text-xs text-emerald-300">
                    https://script.google.com/macros/s/.../exec
                  </code>{" "}
                  dán vào ô bên dưới.
                </li>
              </ol>
            </div>
            <button
              type="button"
              onClick={handleCopyScript}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-900/30 transition hover:bg-emerald-500"
            >
              {copiedScript ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copiedScript ? "Đã copy mã!" : "Copy mã Apps Script"}
            </button>
          </div>

          <pre className="mt-4 max-h-64 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs leading-relaxed text-slate-300">
            <code>{GOOGLE_APPS_SCRIPT_CODE}</code>
          </pre>
        </div>
      )}

      {/* Thông báo trạng thái */}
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

      {/* Bộ chọn nhân sự (Chỉ hiển thị cho Admin) */}
      {isAdmin && staffList.length > 0 && (
        <div className="rounded-2xl border border-slate-800 bg-[#1e293b]/60 p-4 backdrop-blur-md">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Users className="h-4 w-4 text-blue-400" />
            Chọn nhân sự để cấu hình Tab Sheet & Dịch vụ riêng:
          </div>
          <div className="flex flex-wrap gap-2">
            {staffList.map((st) => {
              const active = st.id === selectedOwnerId;
              const configured = Boolean(st.sheetConfig?.sheetTabName);
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => loadConfig(st.id)}
                  className={cn(
                    "flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold transition",
                    active
                      ? "border-blue-500 bg-blue-600 text-white shadow-lg shadow-blue-900/40"
                      : "border-slate-700 bg-slate-900/80 text-slate-300 hover:border-slate-600 hover:bg-slate-800 hover:text-white"
                  )}
                >
                  <span>{st.name || st.email}</span>
                  {configured && (
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-medium",
                        active
                          ? "bg-white/20 text-white"
                          : st.sheetConfig?.enabled
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-slate-700 text-slate-300"
                      )}
                    >
                      Tab: {st.sheetConfig?.sheetTabName}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-800 bg-[#1e293b]/60 py-16 text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-blue-400" />
          Đang tải cấu hình Google Sheet...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Cột trái: Cấu hình Tab Sheet + Dịch vụ & Từ khóa */}
          <div className="space-y-6 lg:col-span-7">
            {/* Card 1: Thông tin Tab Sheet */}
            <div className="rounded-2xl border border-slate-800 bg-[#1e293b]/60 p-5 shadow-lg backdrop-blur-md">
              <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3.5">
                <h2 className="text-base font-bold text-white">
                  1. Cấu hình Tab Google Sheet của nhân sự
                </h2>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-900/70 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-slate-600">
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => setEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-600 bg-slate-950 text-emerald-500 focus:ring-emerald-500"
                  />
                  Bật chạy tự động
                </label>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">
                    Link Apps Script Web App (URL)
                  </label>
                  <input
                    type="url"
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                    className={inputClass}
                  />
                  <p className="mt-1.5 text-xs text-slate-400">
                    Nếu tất cả nhân sự nằm chung 1 file Google Sheet (khác tab), dùng chung cùng 1 link URL này.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">
                      Tên Tab Sheet <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={sheetTabName}
                      onChange={(e) => setSheetTabName(e.target.value)}
                      placeholder="VD: HÀ NỘI, Quân..."
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">
                      Tên ở cột TÊN NV
                    </label>
                    <input
                      type="text"
                      value={staffLabel}
                      onChange={(e) => setStaffLabel(e.target.value)}
                      placeholder="VD: Quân (để trống nếu tab riêng)"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">
                      Giá trị cột Nguồn
                    </label>
                    <input
                      type="text"
                      value={sourceLabel}
                      onChange={(e) => setSourceLabel(e.target.value)}
                      placeholder="Facebook"
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={appendIfMissing}
                      onChange={(e) => setAppendIfMissing(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-600 bg-slate-950 text-blue-500"
                    />
                    Tự thêm dòng mới cuối bảng nếu chưa tạo sẵn dòng ngày/khung giờ đó
                  </label>

                  <input
                    type="password"
                    value={webhookSecret}
                    onChange={(e) => setWebhookSecret(e.target.value)}
                    placeholder="Mã bảo mật (tùy chọn)"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none sm:w-48"
                  />
                </div>

                {lastSyncInfo?.at && (
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 text-xs text-slate-300">
                    <strong className="text-slate-200">Lần đẩy gần nhất:</strong>{" "}
                    {new Date(lastSyncInfo.at).toLocaleString("vi-VN")} —{" "}
                    <span
                      className={cn(
                        "font-semibold",
                        lastSyncInfo.status === "SUCCESS"
                          ? "text-emerald-400"
                          : lastSyncInfo.status === "PARTIAL"
                          ? "text-amber-400"
                          : "text-rose-400"
                      )}
                    >
                      {lastSyncInfo.status}
                    </span>
                    {lastSyncInfo.message ? ` (${lastSyncInfo.message})` : ""}
                  </div>
                )}
              </div>
            </div>

            {/* Card 2: Danh sách Dịch vụ & Từ khóa */}
            <div className="rounded-2xl border border-slate-800 bg-[#1e293b]/60 p-5 shadow-lg backdrop-blur-md">
              <div className="mb-4 flex flex-col gap-3 border-b border-slate-800 pb-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-bold text-white">
                    2. Danh sách Dịch vụ (Nội dung) & Từ khóa lọc tên chiến dịch
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    Tên dịch vụ phải khớp cột <strong className="text-slate-200">Nội dung</strong> trên Sheet. Từ khóa không phân biệt dấu/hoa thường, cách nhau bằng dấu phẩy{" "}
                    <code className="rounded bg-slate-900 px-1 text-slate-200">,</code>.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleAutoSuggest}
                  disabled={suggesting}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-500/15 px-3.5 py-2 text-xs font-semibold text-purple-200 transition hover:bg-purple-500/25 disabled:opacity-60"
                >
                  {suggesting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  Tự quét & Tạo từ khóa
                </button>
              </div>

              {/* Tiêu đề cột cho rõ ràng */}
              <div className="mb-2 hidden grid-cols-12 gap-2 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 sm:grid">
                <div className="col-span-4">Tên dịch vụ (cột Nội dung)</div>
                <div className="col-span-7">Từ khóa lọc tên chiến dịch</div>
                <div className="col-span-1 text-right">Xóa</div>
              </div>

              <div className="space-y-2.5">
                {services.map((row, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 gap-2 rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 sm:grid-cols-12 sm:items-center"
                  >
                    <div className="sm:col-span-4">
                      <input
                        type="text"
                        value={row.serviceName}
                        onChange={(e) => handleUpdateService(idx, "serviceName", e.target.value)}
                        placeholder="VD: Ngực"
                        className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-2 text-sm font-semibold text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-7">
                      <input
                        type="text"
                        value={row.keywordsText}
                        onChange={(e) => handleUpdateService(idx, "keywordsText", e.target.value)}
                        placeholder="VD: nguc, nang nguc, sa tre"
                        className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                    <div className="flex justify-end sm:col-span-1">
                      <button
                        type="button"
                        onClick={() => handleRemoveService(idx)}
                        title="Xóa dịch vụ"
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {unmatchedSuggestNames.length > 0 && (
                <div className="mt-3 rounded-xl border border-amber-800/60 bg-amber-950/40 p-3.5 text-xs text-amber-200">
                  <p className="font-semibold">
                    Các chiến dịch chưa nhận diện tự động ({unmatchedSuggestNames.length}) — bạn có thể thêm dịch vụ/từ khóa riêng ở trên:
                  </p>
                  <ul className="mt-1.5 max-h-28 list-disc space-y-0.5 overflow-auto pl-4 text-amber-300/90">
                    {unmatchedSuggestNames.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4">
                <button
                  type="button"
                  onClick={handleAddService}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
                >
                  <Plus className="h-4 w-4" />
                  Thêm dịch vụ
                </button>

                <button
                  type="button"
                  onClick={handleSaveConfig}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-900/40 transition hover:bg-blue-500 disabled:opacity-60"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Lưu cấu hình
                </button>
              </div>
            </div>
          </div>

          {/* Cột phải: Xem trước số liệu & Đẩy tay / Điền bù ngày cũ */}
          <div className="space-y-6 lg:col-span-5">
            <div className="rounded-2xl border border-slate-800 bg-[#1e293b]/60 p-5 shadow-lg backdrop-blur-md">
              <h2 className="text-base font-bold text-white">
                3. Xem trước & Đẩy sang Google Sheet ngay
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Dùng để kiểm tra số liệu trước hoặc điền bù bất kỳ ngày cũ nào (không làm ảnh hưởng số liệu hôm nay trên Dashboard).
              </p>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">
                    Khung giờ
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(["17h", "24h"] as const).map((slot) => (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => handleSlotChange(slot)}
                        className={cn(
                          "rounded-xl border py-2.5 text-sm font-bold transition",
                          timeSlot === slot
                            ? slot === "17h"
                              ? "border-emerald-500 bg-emerald-600 text-white shadow-lg shadow-emerald-900/40"
                              : "border-blue-500 bg-blue-600 text-white shadow-lg shadow-blue-900/40"
                            : "border-slate-700 bg-slate-900/80 text-slate-300 hover:bg-slate-800 hover:text-white"
                        )}
                      >
                        {slot}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">
                    Ngày báo cáo
                  </label>
                  <input
                    type="date"
                    value={dateYmd}
                    onChange={(e) => setDateYmd(e.target.value)}
                    className={cn(inputClass, "[color-scheme:dark]")}
                  />
                </div>
              </div>

              <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onClick={() => handleRunPush(true)}
                  disabled={runningPreview || runningPush}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 hover:text-white disabled:opacity-60"
                >
                  {runningPreview ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                  Xem trước từ FB
                </button>

                <button
                  type="button"
                  onClick={() => handleRunPush(false)}
                  disabled={runningPreview || runningPush}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-900/40 transition hover:bg-emerald-500 disabled:opacity-60"
                >
                  {runningPush ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  Đẩy sang Sheet ngay
                </button>
              </div>

              {/* Kết quả xem trước / kết quả đẩy */}
              {pushResult && (
                <div className="mt-5 space-y-4 border-t border-slate-800 pt-4">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>
                      Tab: <strong className="text-white">{pushResult.sheetTabName}</strong> • {pushResult.dateStr} ({pushResult.timeSlot})
                    </span>
                    <span>
                      Đã quét <strong className="text-white">{pushResult.syncedAccounts}</strong> TKQC
                    </span>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/60">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-900/90 text-slate-300">
                        <tr>
                          <th className="px-3 py-2.5 font-semibold">Nội dung</th>
                          <th className="px-2 py-2.5 text-right font-semibold">MSG</th>
                          <th className="px-2 py-2.5 text-right font-semibold">Chi Phí</th>
                          <th className="px-2 py-2.5 text-right font-semibold">Lượt Mua</th>
                          <th className="px-2 py-2.5 text-right font-semibold">Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80">
                        {pushResult.items.map((item) => {
                          const rowRes = pushResult.webhookResponse?.results?.find(
                            (r) => r.serviceName === item.serviceName
                          );
                          return (
                            <tr key={item.serviceName} className="hover:bg-slate-900/60">
                              <td className="px-3 py-2.5 font-semibold text-white">
                                <div>{item.serviceName}</div>
                                <div className="text-[11px] font-normal text-slate-400">
                                  {item.matchedCampaignCount} chiến dịch
                                </div>
                              </td>
                              <td className="px-2 py-2.5 text-right font-medium text-slate-200">{item.msg}</td>
                              <td className="px-2 py-2.5 text-right font-semibold text-white">
                                {formatVnd(item.spend)}
                              </td>
                              <td className="px-2 py-2.5 text-right font-semibold text-emerald-400">
                                {item.purchases}
                              </td>
                              <td className="px-2 py-2.5 text-right">
                                {rowRes ? (
                                  <span
                                    className={cn(
                                      "inline-block rounded-md px-2 py-0.5 text-[10px] font-semibold",
                                      rowRes.status === "UPDATED" || rowRes.status === "APPENDED"
                                        ? "bg-emerald-500/20 text-emerald-300"
                                        : "bg-amber-500/20 text-amber-300"
                                    )}
                                    title={rowRes.message}
                                  >
                                    {rowRes.status === "UPDATED"
                                      ? `Dòng ${rowRes.row}`
                                      : rowRes.status === "APPENDED"
                                      ? `Thêm #${rowRes.row}`
                                      : "Chưa thấy dòng"}
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-slate-400">Xem trước</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {pushResult.unmatchedCampaigns.length > 0 && (
                    <div className="rounded-xl border border-amber-800/60 bg-amber-950/40 p-3.5 text-xs">
                      <p className="font-semibold text-amber-200">
                        ⚠️ Có {pushResult.unmatchedCampaigns.length} chiến dịch có chi tiêu nhưng chưa khớp từ khóa dịch vụ nào:
                      </p>
                      <ul className="mt-1.5 max-h-36 space-y-1 overflow-auto text-amber-300/90">
                        {pushResult.unmatchedCampaigns.map((c, idx) => (
                          <li key={idx} className="flex items-center justify-between gap-2">
                            <span className="truncate">{c.name}</span>
                            <span className="shrink-0 font-semibold text-amber-100">{formatVnd(c.spend)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
