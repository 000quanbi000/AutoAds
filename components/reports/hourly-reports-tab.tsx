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
  UserPlus,
  MapPin,
} from "lucide-react";
import { GOOGLE_APPS_SCRIPT_CODE } from "@/lib/google-apps-script-template";
import HourlyExecutiveView from "@/components/reports/hourly-executive-view";
import DateRangePicker from "@/components/ui/date-range-picker";
import { cn } from "@/lib/utils";

interface ServiceRow {
  serviceName: string;
  keywordsText: string;
}

interface StaffProfile {
  id: string;
  ownerId: string;
  profileName: string;
  staffKeywords: string;
  assignedAdAccountIds?: string;
  branchFilter: string; // "ALL" | "HN" | "HCM"
  enabled: boolean;
  webhookUrl: string;
  webhookSecret: string | null;
  sheetTabName: string;
  staffLabel: string;
  sourceLabel: string;
  appendIfMissing: boolean;
  services: Array<{ serviceName: string; keywords: string[] }>;
  lastSyncedAt: string | null;
  lastSyncStatus: string | null;
  lastSyncMessage: string | null;
}

interface HourlyEntry {
  id: string;
  ownerId: string;
  configId?: string | null;
  reportDate: string; // YYYY-MM-DD
  source: string;
  timeSlot: string; // "17h" | "24h"
  branch?: string; // "ALL" | "HN" | "HCM"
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

function getBranchBadge(branch?: string) {
  if (branch === "HN") {
    return { label: "HN", cls: "bg-blue-500/20 text-blue-300 border-blue-500/30" };
  }
  if (branch === "HCM") {
    return { label: "TC2", cls: "bg-orange-500/20 text-orange-300 border-orange-500/30" };
  }
  return { label: "Tất cả", cls: "bg-slate-800 text-slate-400 border-slate-700" };
}

export default function HourlyReportsTab() {
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [loadingEntries, setLoadingEntries] = useState(true);
  const [profiles, setProfiles] = useState<StaffProfile[]>([]);
  const [editingConfigId, setEditingConfigId] = useState<string>("new"); // profile.id hoặc "new"
  const [runTargetId, setRunTargetId] = useState<string>("ALL"); // "ALL" hoặc profile.id

  // Entries table & filters
  const [viewMode, setViewMode] = useState<"executive" | "rows">("executive");
  const [execSlot, setExecSlot] = useState<"17h" | "24h">("17h");
  const [entries, setEntries] = useState<HourlyEntry[]>([]);
  const [filterStaff, setFilterStaff] = useState<string>("all");
  const [filterBranch, setFilterBranch] = useState<string>("all");
  const [filterSlot, setFilterSlot] = useState<string>("all");
  const [filterService, setFilterService] = useState<string>("all");
  const [filterSince, setFilterSince] = useState<string>(() => getLocalVnDateYmd(-14));
  const [filterUntil, setFilterUntil] = useState<string>(() => getLocalVnDateYmd(0));

  // Config panel states
  const [showConfigPanel, setShowConfigPanel] = useState(false);
  const [showScriptGuide, setShowScriptGuide] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);

  // Active profile form fields
  const [profileName, setProfileName] = useState("Quân");
  const [staffKeywords, setStaffKeywords] = useState("");
  const [assignedAdAccountIds, setAssignedAdAccountIds] = useState("");
  const [branchFilter, setBranchFilter] = useState<"ALL" | "HN" | "HCM">("ALL");
  const [enabled, setEnabled] = useState(true);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [sheetTabName, setSheetTabName] = useState("QuânHN");
  const [staffLabel, setStaffLabel] = useState("Quân");
  const [sourceLabel, setSourceLabel] = useState("Facebook");
  const [appendIfMissing, setAppendIfMissing] = useState(false);
  const [services, setServices] = useState<ServiceRow[]>([
    { serviceName: "Ngực", keywordsText: "nguc, nang nguc, nn" },
    { serviceName: "Mũi", keywordsText: "mui, nang mui" },
  ]);

  // Action states
  const [saving, setSaving] = useState(false);
  const [deletingProfile, setDeletingProfile] = useState(false);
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
  const [runningLiveRange, setRunningLiveRange] = useState(false);
  const [liveRangeEntries, setLiveRangeEntries] = useState<HourlyEntry[] | null>(null);
  const [liveRangeLabel, setLiveRangeLabel] = useState<string | null>(null);

  const inputClass =
    "w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2 text-sm text-white placeholder:text-slate-500 transition focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20";

  const populateFormFromProfile = useCallback((p: StaffProfile) => {
    setEditingConfigId(p.id);
    setProfileName(p.profileName || p.staffLabel || "Mặc định");
    setStaffKeywords(p.staffKeywords || "");
    setAssignedAdAccountIds(p.assignedAdAccountIds || "");
    setBranchFilter(
      p.branchFilter === "HN" || p.branchFilter === "HCM" ? p.branchFilter : "ALL"
    );
    setEnabled(p.enabled !== false);
    setWebhookUrl(p.webhookUrl || "");
    setWebhookSecret(p.webhookSecret || "");
    setSheetTabName(p.sheetTabName || "");
    setStaffLabel(p.staffLabel || "");
    setSourceLabel(p.sourceLabel || "Facebook");
    setAppendIfMissing(Boolean(p.appendIfMissing));
    setServices(
      Array.isArray(p.services) && p.services.length > 0
        ? p.services.map((s) => ({
            serviceName: s.serviceName,
            keywordsText: (s.keywords || []).join(", "),
          }))
        : [{ serviceName: "", keywordsText: "" }]
    );
    setUnmatchedSuggestNames([]);
  }, []);

  const startNewProfile = useCallback(
    (sharedWebhook?: string) => {
      const existingUrl =
        sharedWebhook ||
        profiles.find((p) => p.webhookUrl && p.webhookUrl.trim())?.webhookUrl ||
        webhookUrl ||
        "";
      setEditingConfigId("new");
      setProfileName("");
      setStaffKeywords("");
      setAssignedAdAccountIds("");
      setBranchFilter("ALL");
      setEnabled(true);
      setWebhookUrl(existingUrl);
      setWebhookSecret("");
      setSheetTabName("");
      setStaffLabel("");
      setSourceLabel("Facebook");
      setAppendIfMissing(false);
      setServices([
        { serviceName: "Ngực", keywordsText: "nguc, nang nguc, nn" },
        { serviceName: "Mũi", keywordsText: "mui, nang mui" },
      ]);
      setUnmatchedSuggestNames([]);
      setShowConfigPanel(true);
    },
    [profiles, webhookUrl]
  );

  const loadEntries = useCallback(async () => {
    setLoadingEntries(true);
    try {
      const params = new URLSearchParams();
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
  }, [filterSlot, filterSince, filterUntil]);

  const loadProfiles = useCallback(
    async (selectId?: string) => {
      setLoadingConfig(true);
      try {
        const res = await fetch("/api/sheet-reports/config");
        const data = await res.json();
        if (!res.ok) return;

        const list: StaffProfile[] = Array.isArray(data.profiles) ? data.profiles : [];
        setProfiles(list);

        if (list.length > 0) {
          const target =
            (selectId ? list.find((p) => p.id === selectId) : null) ||
            list.find((p) => p.id === editingConfigId) ||
            list[0];
          populateFormFromProfile(target);
          setRunTargetId((prev) =>
            prev === "ALL" || list.some((p) => p.id === prev) ? prev : "ALL"
          );
        } else {
          setEditingConfigId("new");
          setShowConfigPanel(true);
        }
      } catch {
        // ignore
      } finally {
        setLoadingConfig(false);
      }
    },
    [editingConfigId, populateFormFromProfile]
  );

  useEffect(() => {
    loadProfiles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
        body: JSON.stringify({
          staffKeywords,
          branchFilter,
        }),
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
          text: `Đã quét ${data.totalCampaignsScanned || 0} chiến dịch khớp bộ lọc nhưng chưa nhận diện được dịch vụ mẫu. Hãy kiểm tra lại từ khóa tên nhân sự hoặc tự thêm dịch vụ.`,
        });
        return;
      }

      setServices(
        suggested.map((s) => ({
          serviceName: s.serviceName,
          keywordsText: s.keywords.join(", "),
        }))
      );
      setNotice({
        type: "success",
        text: `Đã quét ${data.totalCampaignsScanned} chiến dịch khớp hồ sơ này và tự tạo ${suggested.length} dịch vụ! Bấm "Lưu hồ sơ" để áp dụng.`,
      });
    } catch {
      setNotice({ type: "error", text: "Lỗi kết nối khi quét gợi ý từ khóa." });
    } finally {
      setSuggesting(false);
    }
  }

  async function handleSaveProfile() {
    setSaving(true);
    setNotice(null);
    try {
      const cleanedServices = services
        .map((s) => ({
          serviceName: s.serviceName.trim(),
          keywords: s.keywordsText.split(",").map((k) => k.trim()).filter(Boolean),
        }))
        .filter((s) => s.serviceName.length > 0);

      const finalProfileName = profileName.trim() || staffLabel.trim() || sheetTabName.trim();
      if (!finalProfileName) {
        setNotice({ type: "error", text: "Vui lòng nhập Tên nhân sự / Hồ sơ (VD: Quân, Nam...)." });
        return;
      }

      const res = await fetch("/api/sheet-reports/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          configId: editingConfigId,
          profileName: finalProfileName,
          staffKeywords,
          assignedAdAccountIds,
          branchFilter,
          enabled,
          webhookUrl,
          webhookSecret,
          sheetTabName: sheetTabName.trim() || finalProfileName,
          staffLabel: staffLabel.trim() || finalProfileName,
          sourceLabel,
          appendIfMissing,
          services: cleanedServices,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "error", text: data.error || "Lưu hồ sơ thất bại." });
        return;
      }
      setNotice({
        type: "success",
        text: `Đã lưu hồ sơ "${finalProfileName}" (${cleanedServices.length} dịch vụ). Bạn có thể bấm "Chốt & Lưu vào bảng App" hoặc "Chốt & Đẩy Google Sheet"!`,
      });
      await loadProfiles(data.config?.id);
      loadEntries();
    } catch {
      setNotice({ type: "error", text: "Lỗi kết nối khi lưu hồ sơ." });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteProfile() {
    if (editingConfigId === "new") return;
    if (!window.confirm(`Xóa hồ sơ báo cáo "${profileName}"? (Dữ liệu lịch sử đã chốt vẫn được giữ nguyên)`)) {
      return;
    }
    setDeletingProfile(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/sheet-reports/config?id=${encodeURIComponent(editingConfigId)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setNotice({ type: "error", text: d.error || "Không thể xóa hồ sơ." });
        return;
      }
      setNotice({ type: "success", text: `Đã xóa hồ sơ "${profileName}".` });
      await loadProfiles();
    } catch {
      setNotice({ type: "error", text: "Lỗi kết nối khi xóa hồ sơ." });
    } finally {
      setDeletingProfile(false);
    }
  }

  async function handleRunSnapshot(pushToSheet: boolean) {
    if (profiles.length === 0) {
      setNotice({ type: "error", text: "Hãy tạo và lưu ít nhất 1 hồ sơ nhân sự trước." });
      setShowConfigPanel(true);
      return;
    }

    if (pushToSheet) setRunningPushSheet(true);
    else setRunningSaveApp(true);
    setNotice(null);
    setUnmatchedFromRun([]);

    try {
      const isRunAll = runTargetId === "ALL";
      const res = await fetch("/api/sheet-reports/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          runAll: isRunAll,
          configId: isRunAll ? undefined : runTargetId,
          timeSlot,
          dateYmd,
          syncFromFacebook: true,
          dryRun: false,
          pushToSheet,
        }),
      });
      const rawText = await res.text();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let data: any = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        setNotice({
          type: "error",
          text:
            res.status === 504
              ? "Máy chủ quét Facebook quá thời gian chờ (504). Hãy bấm thử lại sau vài giây."
              : `Máy chủ trả về lỗi HTTP ${res.status}. Hãy thử lại sau vài giây.`,
        });
        loadEntries();
        return;
      }

      if (isRunAll) {
        const allUnmatched: Array<{ name: string; spend: number; msg: number; purchases: number }> = [];
        if (Array.isArray(data.results)) {
          for (const r of data.results) {
            if (Array.isArray(r.unmatchedCampaigns)) allUnmatched.push(...r.unmatchedCampaigns);
          }
        }
        setUnmatchedFromRun(allUnmatched.slice(0, 12));

        if (!res.ok) {
          setNotice({ type: "error", text: data.error || "Lỗi chạy chốt số đồng loạt." });
        } else {
          setNotice({
            type: data.failed > 0 ? "error" : "success",
            text: `Đã quét Facebook 1 lần duy nhất cho ${data.totalConfigs} hồ sơ nhân sự (${data.dateStr} - ${data.timeSlot}): thành công ${data.succeeded}/${data.totalConfigs}${
              data.failed > 0 ? `, lỗi ${data.failed}` : ""
            }!`,
          });
        }
      } else {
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
            text: `Đã chốt số cho "${data.profileName || data.sheetTabName}" từ ${data.syncedAccounts} TKQC và lưu ${data.savedToAppCount || 0} dòng (${data.dateStr} - ${data.timeSlot}) vào bảng bên dưới!`,
          });
        } else {
          const wr = data.webhookResponse;
          setNotice({
            type: "success",
            text: `Đã lưu App + đẩy Tab "${data.sheetTabName}" (${data.dateStr} - ${data.timeSlot}): cập nhật ${wr?.updatedCount || 0} dòng, thêm mới ${wr?.appendedCount || 0} dòng.`,
          });
        }
      }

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

  const enabledProfilesCount = useMemo(
    () => profiles.filter((p) => p.enabled).length,
    [profiles]
  );

  const hasAnyWebhook = useMemo(() => {
    if (runTargetId === "ALL") {
      return profiles.some((p) => p.enabled && p.webhookUrl && p.webhookUrl.trim().startsWith("http"));
    }
    const target = profiles.find((p) => p.id === runTargetId);
    return Boolean(target?.webhookUrl && target.webhookUrl.trim().startsWith("http"));
  }, [profiles, runTargetId]);

  const uniqueStaffLabels = useMemo(
    () => Array.from(new Set(entries.map((e) => e.staffLabel || e.owner?.name || "").filter(Boolean))).sort(),
    [entries]
  );

  const uniqueServices = useMemo(
    () => Array.from(new Set(entries.map((e) => e.serviceName))).sort(),
    [entries]
  );

  const selectedRunProfile = useMemo(
    () => (runTargetId !== "ALL" ? profiles.find((p) => p.id === runTargetId) || null : null),
    [profiles, runTargetId]
  );

  const entriesScopedToProfile = useMemo(() => {
    if (!selectedRunProfile) return entries;
    const targetLabel = (selectedRunProfile.staffLabel || selectedRunProfile.profileName || "").trim().toLowerCase();
    return entries.filter((e) => {
      if (e.configId && e.configId === selectedRunProfile.id) return true;
      const entryLabel = (e.staffLabel || e.owner?.name || "").trim().toLowerCase();
      return Boolean(targetLabel && entryLabel === targetLabel);
    });
  }, [entries, selectedRunProfile]);

  const visibleEntries = useMemo(() => {
    return entriesScopedToProfile.filter((e) => {
      const label = e.staffLabel || e.owner?.name || "";
      if (filterStaff !== "all" && label !== filterStaff) return false;
      if (filterBranch !== "all" && (e.branch || "ALL") !== filterBranch) return false;
      if (filterService !== "all" && e.serviceName !== filterService) return false;
      return true;
    });
  }, [entriesScopedToProfile, filterStaff, filterBranch, filterService]);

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
      "Cơ sở",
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
        e.branch === "HN" ? "Hà Nội (HN)" : e.branch === "HCM" ? "TP.HCM (TC2)" : "Tất cả",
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
            Hồ sơ Nhân sự &amp; Google Sheet ({profiles.length})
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

      {/* Thanh Chốt số thủ công / Chốt TẤT CẢ nhân sự / Đẩy sang Sheet */}
      <div className="rounded-2xl border border-slate-800 bg-[#1e293b]/60 p-4 backdrop-blur-md">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[230px]">
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Hồ sơ nhân sự cần chốt
              </label>
              <select
                value={runTargetId}
                onChange={(e) => setRunTargetId(e.target.value)}
                className={cn(inputClass, "py-2")}
              >
                <option value="ALL" className="bg-slate-900 text-emerald-300">
                  ★ TẤT CẢ hồ sơ đang bật ({enabledProfilesCount} hồ sơ)
                </option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id} className="bg-slate-900 text-white">
                    {p.profileName} {p.branchFilter !== "ALL" ? `[${p.branchFilter}]` : ""} (Tab: {p.sheetTabName})
                  </option>
                ))}
              </select>
            </div>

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
              {runTargetId === "ALL" ? "Chốt TẤT CẢ vào App" : "Chốt & Lưu vào bảng App"}
            </button>

            <button
              type="button"
              onClick={() => handleRunSnapshot(true)}
              disabled={runningSaveApp || runningPushSheet || !hasAnyWebhook}
              title={
                !hasAnyWebhook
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
              {runTargetId === "ALL" ? "Chốt & Đẩy TẤT CẢ Sheet" : "Chốt & Đẩy Google Sheet"}
            </button>
          </div>
        </div>

        {unmatchedFromRun.length > 0 && (
          <div className="mt-3 rounded-xl border border-amber-800/60 bg-amber-950/40 p-3 text-xs">
            <p className="font-semibold text-amber-200">
              ⚠️ Có {unmatchedFromRun.length} chiến dịch có chi tiêu ngày {formatDmy(dateYmd)} nhưng chưa khớp từ khóa dịch vụ nào:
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

      {/* Panel Cấu hình Hồ sơ Nhân sự & Google Sheet (Thu gọn / Mở rộng) */}
      {showConfigPanel && (
        <div className="space-y-4 rounded-2xl border border-blue-900/50 bg-[#1e293b]/70 p-5 shadow-xl backdrop-blur-md">
          <div className="flex flex-col gap-3 border-b border-slate-800 pb-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-bold text-white">
                Quản lý Hồ sơ Báo cáo Nhân sự (Lọc theo tên chiến dịch + Cơ sở)
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Chỉ cần 1 tài khoản Facebook của Admin — tạo không giới hạn hồ sơ cho từng nhân sự bằng từ khóa tên nhân sự trong tên chiến dịch.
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
                  <li>Mở Google Sheet (bằng cửa sổ ẩn danh nếu có nhiều Gmail) → <strong className="text-white">Tiện ích mở rộng → Apps Script</strong> → dán mã xuống dưới cùng (không xóa code cũ) và lưu.</li>
                  <li>Bấm <strong className="text-white">Triển khai → Tùy chọn triển khai mới → Ứng dụng web</strong> (Thực thi: Tôi, Quyền truy cập: Bất kỳ ai).</li>
                  <li>Copy link <code className="text-emerald-300">https://script.google.com/macros/s/.../exec</code> dán vào ô Link Apps Script (dùng chung 1 link cho mọi hồ sơ nhân sự).</li>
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

          {/* Danh sách Hồ sơ Nhân sự + Nút Thêm hồ sơ mới */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <Users className="h-3.5 w-3.5 text-blue-400" />
              Hồ sơ:
            </span>
            {profiles.map((p) => {
              const active = p.id === editingConfigId;
              const br = getBranchBadge(p.branchFilter);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => populateFormFromProfile(p)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition",
                    active
                      ? "border-blue-500 bg-blue-600 text-white shadow"
                      : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
                  )}
                >
                  <span>{p.profileName}</span>
                  {p.branchFilter !== "ALL" && (
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.5 text-[10px]",
                        active ? "bg-white/20 text-white" : br.cls
                      )}
                    >
                      {br.label}
                    </span>
                  )}
                  {!p.enabled && (
                    <span className="rounded bg-slate-700 px-1 text-[10px] text-slate-400">Tắt</span>
                  )}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => startNewProfile()}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl border border-dashed px-3 py-1.5 text-xs font-semibold transition",
                editingConfigId === "new"
                  ? "border-emerald-400 bg-emerald-600/20 text-emerald-300"
                  : "border-emerald-500/50 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
              )}
            >
              <UserPlus className="h-3.5 w-3.5" />
              Thêm hồ sơ nhân sự mới
            </button>
          </div>

          {loadingConfig ? (
            <div className="flex items-center justify-center py-8 text-xs text-slate-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Đang tải danh sách hồ sơ...
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Cột trái: Bộ lọc Tên nhân sự + Cơ sở + Dịch vụ */}
              <div className="space-y-4 lg:col-span-7">
                {/* Bộ lọc nhân sự & cơ sở */}
                <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-900/50 p-3.5 sm:grid-cols-12">
                  <div className="sm:col-span-4">
                    <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Tên hồ sơ / Nhân sự *
                    </label>
                    <input
                      type="text"
                      value={profileName}
                      onChange={(e) => {
                        setProfileName(e.target.value);
                        if (editingConfigId === "new") {
                          setStaffLabel(e.target.value);
                        }
                      }}
                      placeholder="VD: Quân, Nam, Huy..."
                      className={inputClass}
                    />
                  </div>

                  <div className="sm:col-span-5">
                    <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Từ khóa tên NV trong tên chiến dịch
                    </label>
                    <input
                      type="text"
                      value={staffKeywords}
                      onChange={(e) => setStaffKeywords(e.target.value)}
                      placeholder="VD: Quan, Quân (trống = lấy tất cả)"
                      className={inputClass}
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Lọc Cơ sở
                    </label>
                    <select
                      value={branchFilter}
                      onChange={(e) => setBranchFilter(e.target.value as "ALL" | "HN" | "HCM")}
                      className={inputClass}
                    >
                      <option value="ALL" className="bg-slate-900">Tất cả cơ sở</option>
                      <option value="HN" className="bg-slate-900">Hà Nội (HN)</option>
                      <option value="HCM" className="bg-slate-900">TP.HCM (TC2)</option>
                    </select>
                  </div>

                  <div className="sm:col-span-12">
                    <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-indigo-300">
                      4–5 số cuối ID Bài quảng cáo (Ad ID) của nhân sự — dùng để tự chia Doanh thu thực qua Meta API
                    </label>
                    <input
                      type="text"
                      value={assignedAdAccountIds}
                      onChange={(e) => setAssignedAdAccountIds(e.target.value)}
                      placeholder="VD: 0397, 0229 hoặc 0501, 0722, 0728, 30581 (phân cách bằng dấu phẩy)"
                      className={inputClass}
                    />
                    <p className="mt-1 text-[10px] text-slate-400">
                      💡 Nhập danh sách <strong>4–5 số cuối ID bài quảng cáo</strong> (hoặc full Ad ID / TKQC). Khi bạn dán 4 số cuối ID bài + số tiền chốt đơn, app tự gọi Meta API truy ra bài viết &amp; chiến dịch để tự chia đúng Nhân sự &amp; Dịch vụ (kể cả đuôi dùng chung như <code className="text-amber-300">0589</code>).
                    </p>
                  </div>
                </div>

                {/* Danh sách Dịch vụ & Từ khóa */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wide text-slate-300">
                      Danh sách Dịch vụ (Nội dung) &amp; Từ khóa lọc tên chiến dịch
                    </span>
                    <button
                      type="button"
                      onClick={handleAutoSuggest}
                      disabled={suggesting}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/40 bg-purple-500/15 px-3 py-1.5 text-xs font-semibold text-purple-200 hover:bg-purple-500/25 disabled:opacity-60"
                    >
                      {suggesting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                      Tự quét &amp; Tạo từ khóa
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
                          placeholder="Từ khóa cách nhau dấu phẩy (VD: nguc, nn)"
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
              </div>

              {/* Cột phải: Cấu hình Google Sheet (Tùy chọn) + Nút Lưu/Xóa */}
              <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/50 p-4 lg:col-span-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-300">
                    Tự động &amp; Google Sheet (Tùy chọn)
                  </span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-emerald-300">
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) => setEnabled(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-600 bg-slate-950 text-emerald-500"
                    />
                    Tự chốt 17h &amp; 00:05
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
                      placeholder="VD: QuânHN"
                      className={inputClass}
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                    Link Apps Script Web App (dùng chung cho mọi nhân sự)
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

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleSaveProfile}
                    disabled={saving}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-900/30 transition hover:bg-blue-500 disabled:opacity-60"
                  >
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    {editingConfigId === "new" ? "Tạo hồ sơ nhân sự" : "Lưu thay đổi hồ sơ"}
                  </button>

                  {editingConfigId !== "new" && (
                    <button
                      type="button"
                      onClick={handleDeleteProfile}
                      disabled={deletingProfile}
                      title="Xóa hồ sơ này"
                      className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-2.5 text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
                    >
                      {deletingProfile ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Chuyển chế độ xem: Báo cáo Tổng hợp theo mẫu (17h / 24h) vs Bảng từng dòng Sheet */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900/80 p-1">
          <button
            type="button"
            onClick={() => setViewMode("executive")}
            className={cn(
              "rounded-lg px-4 py-2 text-xs font-bold transition",
              viewMode === "executive"
                ? "bg-emerald-600 text-white shadow"
                : "text-slate-400 hover:text-white"
            )}
          >
            📊 Báo cáo Tổng hợp (17h / 24h)
          </button>
          <button
            type="button"
            onClick={() => setViewMode("rows")}
            className={cn(
              "rounded-lg px-4 py-2 text-xs font-bold transition",
              viewMode === "rows"
                ? "bg-blue-600 text-white shadow"
                : "text-slate-400 hover:text-white"
            )}
          >
            📋 Bảng chi tiết từng dòng (Sheet)
          </button>
        </div>

        {viewMode === "executive" && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterBranch}
              onChange={(e) => setFilterBranch(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-white focus:border-blue-500 focus:outline-none"
            >
              <option value="all">Toàn hệ thống</option>
              <option value="HN">Hà Nội (HN)</option>
              <option value="HCM">TP.HCM (TC2)</option>
            </select>

            <DateRangePicker
              since={filterSince}
              until={filterUntil}
              onChange={(s, e) => {
                setFilterSince(s);
                setFilterUntil(e);
                setDateYmd(e);
                setLiveRangeEntries(null);
                setLiveRangeLabel(null);
              }}
            />

            <button
              type="button"
              onClick={async () => {
                if (filterSince === filterUntil) {
                  setLiveRangeEntries(null);
                  setLiveRangeLabel(null);
                  await handleRunSnapshot(false);
                  return;
                }
                // Khoảng nhiều ngày -> Quét trực tiếp 1 phát từ Meta API (khớp 100% Trình quản lý quảng cáo, không thiếu ngày cũ)
                setRunningLiveRange(true);
                setNotice(null);
                try {
                  const res = await fetch("/api/sheet-reports/live-range", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      sinceYmd: filterSince,
                      untilYmd: filterUntil,
                      configId: runTargetId,
                      branchFilter: filterBranch,
                    }),
                  });
                  const d = await res.json().catch(() => ({}));
                  if (!res.ok || !d.success) {
                    setNotice({
                      type: "error",
                      text: d.error || "Không thể quét báo cáo khoảng ngày từ Facebook.",
                    });
                  } else {
                    setLiveRangeEntries(Array.isArray(d.entries) ? d.entries : []);
                    setLiveRangeLabel(
                      `Quét trực tiếp từ Meta API (${formatDmy(filterSince)} → ${formatDmy(
                        filterUntil
                      )} · ${d.syncedAccounts}/${d.totalAccounts} TKQC · khớp 100% Trình quản lý quảng cáo)`
                    );
                    setNotice({
                      type: "success",
                      text: `Đã quét trực tiếp khoảng ${formatDmy(filterSince)} → ${formatDmy(
                        filterUntil
                      )} từ Meta API (${d.syncedAccounts}/${d.totalAccounts} TKQC, ${d.profileCount} hồ sơ nhân sự)!`,
                    });
                  }
                } catch {
                  setNotice({
                    type: "error",
                    text: "Lỗi kết nối khi quét khoảng ngày trực tiếp từ Facebook.",
                  });
                } finally {
                  setRunningLiveRange(false);
                }
              }}
              disabled={runningSaveApp || runningPushSheet || runningLiveRange}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-lg shadow-blue-900/30 transition hover:bg-blue-500 disabled:opacity-60 cursor-pointer"
            >
              {runningSaveApp || runningLiveRange ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              {filterSince !== filterUntil
                ? selectedRunProfile
                  ? `Quét trực tiếp ${selectedRunProfile.profileName}`
                  : "Xác nhận tạo báo cáo (Live Meta)"
                : selectedRunProfile
                ? `Xác nhận quét ${selectedRunProfile.profileName}`
                : "Xác nhận tạo báo cáo"}
            </button>
          </div>
        )}
      </div>

      {liveRangeLabel && viewMode === "executive" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-700/60 bg-indigo-950/40 px-4 py-2 text-xs text-indigo-200">
          <span>⚡ {liveRangeLabel}</span>
          <button
            type="button"
            onClick={() => {
              setLiveRangeEntries(null);
              setLiveRangeLabel(null);
            }}
            className="rounded-lg border border-indigo-600/50 bg-indigo-900/50 px-2.5 py-1 text-[11px] font-semibold text-indigo-100 hover:bg-indigo-800 cursor-pointer"
          >
            Quay về dữ liệu đã lưu DB
          </button>
        </div>
      )}

      {viewMode === "executive" ? (
        <HourlyExecutiveView
          entries={
            liveRangeEntries
              ? liveRangeEntries.map((e) => ({ ...e, timeSlot: execSlot }))
              : entriesScopedToProfile.filter(
                  (e) => filterBranch === "all" || (e.branch || "ALL") === filterBranch
                )
          }
          selectedSlot={execSlot}
          onChangeSlot={(s) => {
            setExecSlot(s);
            setTimeSlot(s);
          }}
          branchCode={filterBranch}
          branchLabel={
            selectedRunProfile
              ? selectedRunProfile.profileName
              : filterBranch === "HN"
              ? "Hà Nội"
              : filterBranch === "HCM"
              ? "TP.HCM"
              : "Toàn hệ thống"
          }
          sinceYmd={filterSince}
          untilYmd={filterUntil}
          onActualsSaved={loadEntries}
        />
      ) : (
      /* BẢNG BÁO CÁO KHUNG GIỜ CHÍNH NGAY TRÊN APP */
      <div className="rounded-2xl border border-slate-800 bg-[#1e293b]/60 p-5 shadow-xl backdrop-blur-md">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <FileSpreadsheet className="h-5 w-5 text-emerald-400" />
              Bảng báo cáo khung giờ (17h / 24h)
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Lưu tự động theo từng ngày, nhân sự, cơ sở &amp; dịch vụ — giống hệt mẫu Google Sheet công ty.
            </p>
          </div>

          {/* Bộ lọc bảng */}
          <div className="flex flex-wrap items-center gap-2">
            {uniqueStaffLabels.length > 0 && (
              <select
                value={filterStaff}
                onChange={(e) => setFilterStaff(e.target.value)}
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-white focus:border-blue-500 focus:outline-none"
              >
                <option value="all">Tất cả nhân sự</option>
                {uniqueStaffLabels.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            )}

            <select
              value={filterBranch}
              onChange={(e) => setFilterBranch(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-white focus:border-blue-500 focus:outline-none"
            >
              <option value="all">Mọi cơ sở</option>
              <option value="HN">Hà Nội (HN)</option>
              <option value="HCM">TP.HCM (TC2)</option>
              <option value="ALL">Không chia cơ sở</option>
            </select>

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

            <DateRangePicker
              since={filterSince}
              until={filterUntil}
              onChange={(s, e) => {
                setFilterSince(s);
                setFilterUntil(e);
                setDateYmd(e);
              }}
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
          <table className="w-full min-w-[980px] text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-900/90 text-[11px] uppercase tracking-wider text-slate-300">
              <tr>
                <th className="px-3 py-3 font-semibold">Ngày</th>
                <th className="px-3 py-3 font-semibold">Cơ sở</th>
                <th className="px-3 py-3 font-semibold">Khung giờ</th>
                <th className="px-3 py-3 font-semibold">Nội dung</th>
                <th className="px-3 py-3 text-right font-semibold">MSG</th>
                <th className="px-3 py-3 text-right font-semibold">Chi Phí</th>
                <th className="px-3 py-3 text-right font-semibold">CP/MSG</th>
                <th className="px-3 py-3 text-right font-semibold" title="Tự động điền vào cột Lượt Mua trên Google Sheet">
                  BĐTT
                </th>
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
                      Mở nút <strong>Hồ sơ Nhân sự &amp; Google Sheet</strong> để thêm các nhân sự rồi bấm <strong>&quot;Chốt TẤT CẢ vào App&quot;</strong>!
                    </p>
                  </td>
                </tr>
              ) : (
                visibleEntries.map((row) => {
                  const cpMsg = row.msg > 0 ? row.spend / row.msg : 0;
                  const cpBuy = row.purchases > 0 ? row.spend / row.purchases : 0;
                  const br = getBranchBadge(row.branch);
                  return (
                    <tr key={row.id} className="transition hover:bg-slate-900/70">
                      <td className="px-3 py-2.5 font-semibold text-white">
                        {formatDmy(row.reportDate)}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={cn("inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold", br.cls)}>
                          <MapPin className="h-2.5 w-2.5" />
                          {br.label}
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
                      <td className="px-3 py-2.5 font-semibold text-slate-200">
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
      )}
    </div>
  );
}
