"use client";

import { Fragment, useState, useEffect, useMemo, useCallback } from "react";
import {
  Building2,
  MapPin,
  Loader2,
  RefreshCw,
  Download,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  SlidersHorizontal,
  Plus,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  MessageCircle,
  ShoppingBag,
  DollarSign,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface AdAccount {
  id: string;
  name: string;
  currency?: string;
  fbAccountId?: string | null;
  ownerId?: string | null;
  owner?: {
    id: string;
    name: string | null;
    email: string;
  } | null;
}

interface Campaign {
  id: string;
  adAccountId: string;
  name: string;
  status: string;
  spend: number;
  messagingConversations: number;
  conversions: number;
  adAccount?: AdAccount;
}

interface ServiceRule {
  serviceName: string;
  keywordsText: string;
}

type BranchKey = "HN" | "HCM" | "OTHER";

interface BranchServiceRow {
  key: string;
  branch: BranchKey;
  branchLabel: string;
  serviceName: string;
  msg: number;
  spend: number;
  purchases: number;
  campaigns: Campaign[];
}

const DEFAULT_USD_TO_VND = 25500;

const DATE_PRESET_LABELS: Record<string, string> = {
  today: "Hôm nay",
  yesterday: "Hôm qua",
  last_7d: "7 ngày qua",
  last_30d: "30 ngày qua",
  this_month: "Tháng này",
  custom: "Tùy chỉnh ngày...",
};

const DEFAULT_SERVICES: ServiceRule[] = [
  { serviceName: "Ngực", keywordsText: "nguc, nang nguc, nn, sa tre, v1" },
  { serviceName: "Mũi", keywordsText: "mui, nang mui, cau truc, boc sun" },
  { serviceName: "Mắt", keywordsText: "mat, cat mi, mi, bam mi, cung may" },
  { serviceName: "Hút mỡ", keywordsText: "hut mo, mo bung, thanh bung, v2" },
];

function normalizeText(str: string): string {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function extractRawFbId(id: string): string {
  const idx = id.indexOf("_");
  return idx !== -1 ? id.slice(idx + 1) : id;
}

function matchesKeyword(normName: string, rawKw: string): boolean {
  const normKw = normalizeText(rawKw);
  if (!normKw) return false;
  if (normKw.length <= 3) {
    const escaped = normKw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i").test(normName);
  }
  return normName.includes(normKw);
}

/**
 * Nhận diện cơ sở từ tên chiến dịch:
 * - Chứa "HN" (độc lập / phân tách bằng dấu gạch, khoảng trắng, ngoặc...) -> Hà Nội
 * - Chứa "TC2" -> Sài Gòn / TP. Hồ Chí Minh
 */
function detectBranch(campaignName: string, hnKeywords: string[], hcmKeywords: string[]): BranchKey {
  const norm = normalizeText(campaignName);
  if (hcmKeywords.some((kw) => matchesKeyword(norm, kw))) return "HCM";
  if (hnKeywords.some((kw) => matchesKeyword(norm, kw))) return "HN";
  return "OTHER";
}

function formatVnd(n: number): string {
  return Math.round(n || 0).toLocaleString("vi-VN") + " đ";
}

function getServiceBadgeClass(serviceName: string): string {
  const norm = normalizeText(serviceName);
  if (norm.includes("nguc")) return "bg-rose-500/20 text-rose-300 border-rose-500/30";
  if (norm.includes("mui")) return "bg-amber-500/20 text-amber-300 border-amber-500/30";
  if (norm.includes("mat") || norm.includes("mi")) return "bg-cyan-500/20 text-cyan-300 border-cyan-500/30";
  if (norm.includes("mo") || norm.includes("bung")) return "bg-purple-500/20 text-purple-300 border-purple-500/30";
  return "bg-indigo-500/20 text-indigo-300 border-indigo-500/30";
}

function getLocalVnYmd(offsetDays = 0): string {
  const now = new Date();
  const vnMs = now.getTime() + 7 * 60 * 60 * 1000 + offsetDays * 24 * 60 * 60 * 1000;
  const d = new Date(vnMs);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(
    d.getUTCDate()
  ).padStart(2, "0")}`;
}

export default function BranchReportsTab() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [branchFilter, setBranchFilter] = useState<"ALL" | BranchKey>("ALL");
  const [ownerFilter, setOwnerFilter] = useState<string>("all");
  const [datePreset, setDatePreset] = useState<string>("today");
  const [customSince, setCustomSince] = useState<string>(() => getLocalVnYmd(-6));
  const [customUntil, setCustomUntil] = useState<string>(() => getLocalVnYmd(0));

  // Sync state
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState<{ done: number; total: number } | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Service & Branch keyword rules
  const [showRulesPanel, setShowRulesPanel] = useState(false);
  const [hnKeywordsText, setHnKeywordsText] = useState("HN");
  const [hcmKeywordsText, setHcmKeywordsText] = useState("TC2");
  const [serviceRules, setServiceRules] = useState<ServiceRule[]>(DEFAULT_SERVICES);

  // Expandable rows
  const [expandedRowKey, setExpandedRowKey] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [campRes, cfgRes] = await Promise.all([
        fetch("/api/campaigns"),
        fetch("/api/sheet-reports/config?includeMerged=true"),
      ]);
      if (campRes.ok) {
        const campData = await campRes.json();
        setCampaigns(Array.isArray(campData) ? campData : []);
      }
      if (cfgRes.ok) {
        const cfgData = await cfgRes.json();
        const merged: Array<{ serviceName: string; keywords: string[] }> =
          Array.isArray(cfgData.mergedServices) && cfgData.mergedServices.length > 0
            ? cfgData.mergedServices
            : Array.isArray(cfgData.config?.services)
            ? cfgData.config.services
            : [];
        if (merged.length > 0) {
          setServiceRules(
            merged.map((s) => ({
              serviceName: s.serviceName,
              keywordsText: (s.keywords || []).join(", "),
            }))
          );
        }
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const onSynced = () => loadData();
    window.addEventListener("autoads:synced", onSynced);
    return () => window.removeEventListener("autoads:synced", onSynced);
  }, [loadData]);

  // Unique owners from campaigns
  const owners = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of campaigns) {
      if (c.adAccount?.ownerId) {
        map.set(
          c.adAccount.ownerId,
          c.adAccount.owner?.name || c.adAccount.owner?.email || c.adAccount.ownerId
        );
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [campaigns]);

  // Sync Facebook for selected date range & owner
  async function handleSyncFacebook() {
    setSyncing(true);
    setSyncProgress(null);
    setNotice(null);
    try {
      const qs = ownerFilter !== "all" ? `?ownerId=${encodeURIComponent(ownerFilter)}` : "";
      const listRes = await fetch(`/api/facebook/sync-all${qs}`);
      const listData = await listRes.json();
      if (!listRes.ok || !Array.isArray(listData.accounts)) {
        setNotice({ type: "error", text: listData.error || "Không lấy được danh sách TKQC." });
        return;
      }

      const accounts: Array<{ id: string }> = listData.accounts;
      if (accounts.length === 0) {
        setNotice({ type: "error", text: "Chưa có tài khoản quảng cáo Facebook nào để đồng bộ." });
        return;
      }

      setSyncProgress({ done: 0, total: accounts.length });
      const BATCH_SIZE = 20;
      let done = 0;
      let syncedCount = 0;

      for (let i = 0; i < accounts.length; i += BATCH_SIZE) {
        const batch = accounts.slice(i, i + BATCH_SIZE);
        const bodyPayload: Record<string, unknown> = {
          adAccountIds: batch.map((a) => a.id),
          datePreset: datePreset === "custom" ? "today" : datePreset,
        };
        if (datePreset === "custom") {
          bodyPayload.since = customSince;
          bodyPayload.until = customUntil;
        }
        const res = await fetch("/api/facebook/sync-all", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(bodyPayload),
        });
        if (res.ok) {
          const d = await res.json();
          syncedCount += d.syncedAccounts || batch.length;
        }
        done = Math.min(accounts.length, i + batch.length);
        setSyncProgress({ done, total: accounts.length });
      }

      await loadData();
      setNotice({
        type: "success",
        text: `Đã đồng bộ số liệu từ ${syncedCount}/${accounts.length} TKQC Facebook (${
          datePreset === "custom" ? `${customSince} → ${customUntil}` : DATE_PRESET_LABELS[datePreset]
        }).`,
      });
    } catch {
      setNotice({ type: "error", text: "Lỗi kết nối khi đồng bộ dữ liệu Facebook." });
    } finally {
      setSyncing(false);
      setSyncProgress(null);
    }
  }

  const hnKeywords = useMemo(
    () => hnKeywordsText.split(",").map((k) => k.trim()).filter(Boolean),
    [hnKeywordsText]
  );
  const hcmKeywords = useMemo(
    () => hcmKeywordsText.split(",").map((k) => k.trim()).filter(Boolean),
    [hcmKeywordsText]
  );

  // Filter campaigns by owner & deduplicate shared Ad Accounts when viewing all owners
  const scopedCampaigns = useMemo(() => {
    const filtered = campaigns.filter((c) => {
      if (ownerFilter !== "all" && c.adAccount?.ownerId !== ownerFilter) return false;
      return (c.spend || 0) > 0 || (c.messagingConversations || 0) > 0 || (c.conversions || 0) > 0;
    });

    if (ownerFilter === "all") {
      const dedup = new Map<string, Campaign>();
      for (const c of filtered) {
        const key = `${c.adAccount?.fbAccountId || c.adAccountId}:${extractRawFbId(c.id)}`;
        const existing = dedup.get(key);
        if (!existing || (c.spend || 0) > (existing.spend || 0)) {
          dedup.set(key, c);
        }
      }
      return Array.from(dedup.values());
    }
    return filtered;
  }, [campaigns, ownerFilter]);

  // Compute branch summaries + service breakdown rows + unmatched campaigns
  const { branchTotals, serviceRows, unmatchedByBranch } = useMemo(() => {
    const totals: Record<
      BranchKey,
      { spend: number; msg: number; purchases: number; campaignCount: number }
    > = {
      HN: { spend: 0, msg: 0, purchases: 0, campaignCount: 0 },
      HCM: { spend: 0, msg: 0, purchases: 0, campaignCount: 0 },
      OTHER: { spend: 0, msg: 0, purchases: 0, campaignCount: 0 },
    };

    const groupedByBranch: Record<BranchKey, Campaign[]> = {
      HN: [],
      HCM: [],
      OTHER: [],
    };

    for (const c of scopedCampaigns) {
      const br = detectBranch(c.name, hnKeywords, hcmKeywords);
      const spendVnd =
        c.adAccount?.currency?.toUpperCase() === "USD"
          ? (c.spend || 0) * DEFAULT_USD_TO_VND
          : c.spend || 0;
      totals[br].spend += spendVnd;
      totals[br].msg += c.messagingConversations || 0;
      totals[br].purchases += c.conversions || 0;
      totals[br].campaignCount += 1;
      groupedByBranch[br].push({ ...c, spend: spendVnd });
    }

    const parsedRules = serviceRules
      .map((r) => ({
        serviceName: r.serviceName.trim(),
        keywords: r.keywordsText.split(",").map((k) => k.trim()).filter(Boolean),
      }))
      .filter((r) => r.serviceName.length > 0 && r.keywords.length > 0);

    const rows: BranchServiceRow[] = [];
    const unmatched: Array<{ branch: BranchKey; campaign: Campaign }> = [];

    const branchList: Array<{ key: BranchKey; label: string }> = [
      { key: "HN", label: "Hà Nội (HN)" },
      { key: "HCM", label: "TP.HCM (TC2)" },
      { key: "OTHER", label: "Chưa gắn cơ sở" },
    ];

    for (const b of branchList) {
      if (branchFilter !== "ALL" && branchFilter !== b.key) continue;
      // Ẩn nhóm "Chưa gắn cơ sở" ở bảng chính khi đang chọn "ALL" nếu không có chiến dịch nào
      if (b.key === "OTHER" && groupedByBranch.OTHER.length === 0) continue;

      const branchCamps = groupedByBranch[b.key];
      const matchedIds = new Set<string>();

      for (const rule of parsedRules) {
        // Mỗi chiến dịch chỉ được tính vào tối đa 1 dịch vụ (tránh cộng đúp khi 2 dịch vụ trùng từ khóa như "Mí" và "Mắt")
        const matched = branchCamps.filter((c) => {
          if (matchedIds.has(c.id)) return false;
          const norm = normalizeText(c.name);
          return rule.keywords.some((kw) => matchesKeyword(norm, kw));
        });

        for (const m of matched) matchedIds.add(m.id);

        // Nếu đang xem OTHER thì chỉ hiện dòng có chi tiêu; còn HN & HCM hiện đủ mọi dịch vụ đã cấu hình
        const spend = matched.reduce((s, c) => s + (c.spend || 0), 0);
        const msg = matched.reduce((s, c) => s + (c.messagingConversations || 0), 0);
        const purchases = matched.reduce((s, c) => s + (c.conversions || 0), 0);

        if (b.key === "OTHER" && matched.length === 0) continue;

        rows.push({
          key: `${b.key}::${rule.serviceName}`,
          branch: b.key,
          branchLabel: b.label,
          serviceName: rule.serviceName,
          msg,
          spend: Math.round(spend),
          purchases,
          campaigns: matched.sort((a, bCamp) => (bCamp.spend || 0) - (a.spend || 0)),
        });
      }

      for (const c of branchCamps) {
        if (!matchedIds.has(c.id)) {
          unmatched.push({ branch: b.key, campaign: c });
        }
      }
    }

    return {
      branchTotals: totals,
      serviceRows: rows,
      unmatchedByBranch: unmatched.sort((a, b) => (b.campaign.spend || 0) - (a.campaign.spend || 0)),
    };
  }, [scopedCampaigns, hnKeywords, hcmKeywords, serviceRules, branchFilter]);

  const tableTotals = useMemo(() => {
    const msg = serviceRows.reduce((s, r) => s + r.msg, 0);
    const spend = serviceRows.reduce((s, r) => s + r.spend, 0);
    const purchases = serviceRows.reduce((s, r) => s + r.purchases, 0);
    const campaignsCount = serviceRows.reduce((s, r) => s + r.campaigns.length, 0);
    return {
      msg,
      spend,
      purchases,
      campaignsCount,
      cpMsg: msg > 0 ? spend / msg : 0,
      cpBuy: purchases > 0 ? spend / purchases : 0,
    };
  }, [serviceRows]);

  function handleExportCsv() {
    const headers = [
      "Cơ sở",
      "Nội dung (Dịch vụ)",
      "Số chiến dịch",
      "MSG",
      "Chi Phí",
      "CP/MSG",
      "Bắt đầu thanh toán",
      "CP/BĐTT",
    ];
    const rows = serviceRows.map((r) => [
      r.branchLabel,
      r.serviceName,
      r.campaigns.length,
      r.msg,
      Math.round(r.spend),
      r.msg > 0 ? Math.round(r.spend / r.msg) : "",
      r.purchases,
      r.purchases > 0 ? Math.round(r.spend / r.purchases) : "",
    ]);
    const csv =
      "\uFEFF" +
      [headers, ...rows]
        .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
        .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bao-cao-co-so-${branchFilter.toLowerCase()}-${getLocalVnYmd(0)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5 text-slate-100">
      {/* Thanh lọc Cơ sở + Nhân sự + Khung ngày + Đồng bộ FB */}
      <div className="rounded-2xl border border-slate-800 bg-[#1e293b]/60 p-4 backdrop-blur-md">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          {/* Nút chọn cơ sở nhanh */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: "ALL", label: "Tất cả cơ sở" },
                { key: "HN", label: "Hà Nội (HN)" },
                { key: "HCM", label: "TP.HCM (TC2)" },
                { key: "OTHER", label: "Chưa gắn cơ sở" },
              ] as const
            ).map((b) => (
              <button
                key={b.key}
                type="button"
                onClick={() => setBranchFilter(b.key)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition",
                  branchFilter === b.key
                    ? b.key === "HN"
                      ? "border-blue-500 bg-blue-600 text-white shadow-lg shadow-blue-900/40"
                      : b.key === "HCM"
                      ? "border-orange-500 bg-orange-600 text-white shadow-lg shadow-orange-900/40"
                      : "border-emerald-500 bg-emerald-600 text-white shadow-lg shadow-emerald-900/40"
                    : "border-slate-700 bg-slate-900/80 text-slate-300 hover:bg-slate-800 hover:text-white"
                )}
              >
                <MapPin className="h-3.5 w-3.5" />
                {b.label}
              </button>
            ))}
          </div>

          {/* Bộ lọc Nhân sự + Khung ngày + Nút hành động */}
          <div className="flex flex-wrap items-center gap-2">
            {owners.length > 1 && (
              <select
                value={ownerFilter}
                onChange={(e) => setOwnerFilter(e.target.value)}
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-white focus:border-blue-500 focus:outline-none"
              >
                <option value="all">Tất cả nhân sự</option>
                {owners.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            )}

            <select
              value={datePreset}
              onChange={(e) => setDatePreset(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-white focus:border-blue-500 focus:outline-none"
            >
              {Object.entries(DATE_PRESET_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>

            {datePreset === "custom" && (
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={customSince}
                  onChange={(e) => setCustomSince(e.target.value)}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white [color-scheme:dark]"
                />
                <span className="text-xs text-slate-500">→</span>
                <input
                  type="date"
                  value={customUntil}
                  onChange={(e) => setCustomUntil(e.target.value)}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white [color-scheme:dark]"
                />
              </div>
            )}

            <button
              type="button"
              onClick={handleSyncFacebook}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg shadow-blue-900/30 transition hover:bg-blue-500 disabled:opacity-60"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", syncing && "animate-spin")} />
              {syncProgress ? `Đang quét ${syncProgress.done}/${syncProgress.total}...` : "Đồng bộ FB"}
            </button>

            <button
              type="button"
              onClick={() => setShowRulesPanel((v) => !v)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition",
                showRulesPanel
                  ? "border-purple-500 bg-purple-600 text-white"
                  : "border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Từ khóa
              {showRulesPanel ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={serviceRows.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-emerald-400" />
              Xuất CSV
            </button>
          </div>
        </div>
      </div>

      {/* Thông báo */}
      {notice && (
        <div
          className={cn(
            "flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm",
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

      {/* Panel tùy chỉnh từ khóa Cơ sở & Dịch vụ */}
      {showRulesPanel && (
        <div className="space-y-4 rounded-2xl border border-purple-900/50 bg-[#1e293b]/70 p-4 backdrop-blur-md">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-blue-300">
                Từ khóa nhận diện cơ sở Hà Nội
              </label>
              <input
                type="text"
                value={hnKeywordsText}
                onChange={(e) => setHnKeywordsText(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-orange-300">
                Từ khóa nhận diện cơ sở Sài Gòn / TP.HCM
              </label>
              <input
                type="text"
                value={hcmKeywordsText}
                onChange={(e) => setHcmKeywordsText(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-orange-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                Danh sách Dịch vụ & Từ khóa lọc (tự nạp từ Cấu hình khung giờ)
              </span>
              <button
                type="button"
                onClick={() =>
                  setServiceRules((prev) => [...prev, { serviceName: "", keywordsText: "" }])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm dịch vụ
              </button>
            </div>
            {serviceRules.map((r, idx) => (
              <div key={idx} className="grid grid-cols-12 items-center gap-2">
                <input
                  type="text"
                  value={r.serviceName}
                  onChange={(e) =>
                    setServiceRules((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, serviceName: e.target.value } : row))
                    )
                  }
                  placeholder="Tên dịch vụ"
                  className="col-span-4 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm font-semibold text-white"
                />
                <input
                  type="text"
                  value={r.keywordsText}
                  onChange={(e) =>
                    setServiceRules((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, keywordsText: e.target.value } : row))
                    )
                  }
                  placeholder="Từ khóa cách nhau dấu phẩy"
                  className="col-span-7 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => setServiceRules((prev) => prev.filter((_, i) => i !== idx))}
                  className="col-span-1 flex justify-center rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3 Card KPI So sánh nhanh Hà Nội vs TP.HCM */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Card Hà Nội */}
        <div
          onClick={() => setBranchFilter(branchFilter === "HN" ? "ALL" : "HN")}
          className={cn(
            "cursor-pointer rounded-2xl border p-4 transition",
            branchFilter === "HN"
              ? "border-blue-500 bg-blue-950/40 shadow-lg shadow-blue-950/50"
              : "border-blue-900/40 bg-[#1e293b]/60 hover:border-blue-700/60"
          )}
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-blue-300">
              <Building2 className="h-4 w-4" />
              Cơ sở Hà Nội (HN)
            </span>
            <span className="rounded-full bg-blue-500/20 px-2 py-0.5 text-[11px] font-semibold text-blue-200">
              {branchTotals.HN.campaignCount} CD
            </span>
          </div>
          <p className="mt-2 text-2xl font-black text-white">{formatVnd(branchTotals.HN.spend)}</p>
          <div className="mt-2.5 flex items-center gap-4 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1">
              <MessageCircle className="h-3.5 w-3.5 text-sky-400" />
              <strong>{branchTotals.HN.msg}</strong> MSG
            </span>
            <span className="inline-flex items-center gap-1">
              <ShoppingBag className="h-3.5 w-3.5 text-emerald-400" />
              <strong>{branchTotals.HN.purchases}</strong> BĐTT
            </span>
          </div>
        </div>

        {/* Card TP.HCM */}
        <div
          onClick={() => setBranchFilter(branchFilter === "HCM" ? "ALL" : "HCM")}
          className={cn(
            "cursor-pointer rounded-2xl border p-4 transition",
            branchFilter === "HCM"
              ? "border-orange-500 bg-orange-950/40 shadow-lg shadow-orange-950/50"
              : "border-orange-900/40 bg-[#1e293b]/60 hover:border-orange-700/60"
          )}
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-orange-300">
              <Building2 className="h-4 w-4" />
              Sài Gòn / TP.HCM (TC2)
            </span>
            <span className="rounded-full bg-orange-500/20 px-2 py-0.5 text-[11px] font-semibold text-orange-200">
              {branchTotals.HCM.campaignCount} CD
            </span>
          </div>
          <p className="mt-2 text-2xl font-black text-white">{formatVnd(branchTotals.HCM.spend)}</p>
          <div className="mt-2.5 flex items-center gap-4 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1">
              <MessageCircle className="h-3.5 w-3.5 text-sky-400" />
              <strong>{branchTotals.HCM.msg}</strong> MSG
            </span>
            <span className="inline-flex items-center gap-1">
              <ShoppingBag className="h-3.5 w-3.5 text-emerald-400" />
              <strong>{branchTotals.HCM.purchases}</strong> BĐTT
            </span>
          </div>
        </div>

        {/* Card Chưa gắn cơ sở / Tổng */}
        <div
          onClick={() => setBranchFilter(branchFilter === "OTHER" ? "ALL" : "OTHER")}
          className={cn(
            "cursor-pointer rounded-2xl border p-4 transition",
            branchFilter === "OTHER"
              ? "border-slate-400 bg-slate-800/70"
              : "border-slate-800 bg-[#1e293b]/60 hover:border-slate-700"
          )}
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-300">
              <DollarSign className="h-4 w-4 text-slate-400" />
              Chưa gắn mã HN / TC2
            </span>
            <span className="rounded-full bg-slate-700 px-2 py-0.5 text-[11px] font-semibold text-slate-200">
              {branchTotals.OTHER.campaignCount} CD
            </span>
          </div>
          <p className="mt-2 text-2xl font-black text-slate-200">{formatVnd(branchTotals.OTHER.spend)}</p>
          <div className="mt-2.5 flex items-center gap-4 text-xs text-slate-400">
            <span>
              <strong>{branchTotals.OTHER.msg}</strong> MSG
            </span>
            <span>
              <strong>{branchTotals.OTHER.purchases}</strong> BĐTT
            </span>
          </div>
        </div>
      </div>

      {/* Bảng báo cáo từng dịch vụ theo cơ sở (format chuẩn như tab Báo cáo khung giờ) */}
      <div className="rounded-2xl border border-slate-800 bg-[#1e293b]/60 p-5 shadow-xl backdrop-blur-md">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-white">
              Bảng chi tiết theo Cơ sở &amp; Dịch vụ
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Bấm vào từng dòng dịch vụ để xem danh sách các chiến dịch Facebook thuộc cơ sở đó.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/60">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-900/90 text-[11px] uppercase tracking-wider text-slate-300">
              <tr>
                <th className="px-3 py-3 font-semibold">Cơ sở</th>
                <th className="px-3 py-3 font-semibold">Nội dung (Dịch vụ)</th>
                <th className="px-3 py-3 text-right font-semibold">Số CD</th>
                <th className="px-3 py-3 text-right font-semibold">MSG</th>
                <th className="px-3 py-3 text-right font-semibold">Chi Phí</th>
                <th className="px-3 py-3 text-right font-semibold">CP/MSG</th>
                <th className="px-3 py-3 text-right font-semibold">BĐTT</th>
                <th className="px-3 py-3 text-right font-semibold">CP/BĐTT</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-blue-400" />
                    Đang tổng hợp số liệu theo cơ sở...
                  </td>
                </tr>
              ) : serviceRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    Chưa có chiến dịch nào phát sinh chi tiêu cho bộ lọc hiện tại. Hãy bấm <strong>Đồng bộ FB</strong>.
                  </td>
                </tr>
              ) : (
                serviceRows.map((row) => {
                  const cpMsg = row.msg > 0 ? row.spend / row.msg : 0;
                  const cpBuy = row.purchases > 0 ? row.spend / row.purchases : 0;
                  const isExpanded = expandedRowKey === row.key;
                  return (
                    <Fragment key={row.key}>
                      <tr
                        onClick={() => setExpandedRowKey(isExpanded ? null : row.key)}
                        className="cursor-pointer transition hover:bg-slate-900/80"
                      >
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-1.5">
                            <ChevronRight
                              className={cn(
                                "h-3.5 w-3.5 text-slate-500 transition-transform",
                                isExpanded && "rotate-90 text-white"
                              )}
                            />
                            <span
                              className={cn(
                                "inline-block rounded-md px-2.5 py-0.5 text-[11px] font-bold",
                                row.branch === "HN"
                                  ? "bg-blue-600/80 text-white"
                                  : row.branch === "HCM"
                                  ? "bg-orange-600/80 text-white"
                                  : "bg-slate-700 text-slate-200"
                              )}
                            >
                              {row.branchLabel}
                            </span>
                          </div>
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
                        <td className="px-3 py-2.5 text-right text-slate-300">
                          {row.campaigns.length}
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
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-900/50">
                          <td colSpan={8} className="px-6 py-3">
                            {row.campaigns.length === 0 ? (
                              <p className="text-xs text-slate-500">Không có chiến dịch nào phát sinh chi tiêu.</p>
                            ) : (
                              <div className="space-y-1.5">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                                  Danh sách chiến dịch ({row.campaigns.length}):
                                </p>
                                {row.campaigns.map((c) => (
                                  <div
                                    key={c.id}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-950/70 px-3 py-2 text-xs"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <p className="truncate font-medium text-slate-100">{c.name}</p>
                                      <p className="text-[11px] text-slate-500">
                                        {c.adAccount?.name || "TKQC"}
                                        {c.adAccount?.owner?.name ? ` • ${c.adAccount.owner.name}` : ""}
                                      </p>
                                    </div>
                                    <div className="flex items-center gap-4 shrink-0">
                                      <span className="text-slate-300">
                                        MSG: <strong className="text-white">{c.messagingConversations || 0}</strong>
                                      </span>
                                      <span className="font-bold text-white">{formatVnd(c.spend)}</span>
                                      <span className="text-emerald-400">
                                        BĐTT: <strong>{c.conversions || 0}</strong>
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
            {serviceRows.length > 0 && (
              <tfoot className="border-t-2 border-slate-700 bg-slate-900/95 font-bold text-white">
                <tr>
                  <td colSpan={2} className="px-3 py-3 text-xs uppercase tracking-wide text-blue-300">
                    TỔNG CỘNG
                  </td>
                  <td className="px-3 py-3 text-right text-slate-300">{tableTotals.campaignsCount}</td>
                  <td className="px-3 py-3 text-right">{tableTotals.msg.toLocaleString("vi-VN")}</td>
                  <td className="px-3 py-3 text-right">{formatVnd(tableTotals.spend)}</td>
                  <td className="px-3 py-3 text-right text-slate-300">
                    {tableTotals.cpMsg > 0 ? formatVnd(tableTotals.cpMsg) : "—"}
                  </td>
                  <td className="px-3 py-3 text-right text-emerald-400">
                    {tableTotals.purchases.toLocaleString("vi-VN")}
                  </td>
                  <td className="px-3 py-3 text-right text-amber-300">
                    {tableTotals.cpBuy > 0 ? formatVnd(tableTotals.cpBuy) : "—"}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Cảnh báo các chiến dịch thuộc cơ sở nhưng chưa khớp dịch vụ nào */}
        {unmatchedByBranch.length > 0 && (
          <div className="mt-4 rounded-xl border border-amber-800/60 bg-amber-950/35 p-3.5 text-xs">
            <p className="font-semibold text-amber-200">
              ⚠️ Có {unmatchedByBranch.length} chiến dịch có chi tiêu chưa khớp từ khóa dịch vụ nào (bấm nút &quot;Từ khóa&quot; ở trên để bổ sung):
            </p>
            <div className="mt-2 max-h-40 space-y-1 overflow-auto">
              {unmatchedByBranch.map(({ branch, campaign }) => (
                <div
                  key={campaign.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-amber-950/40 px-2.5 py-1.5 text-amber-200/90"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                      {branch === "HN" ? "HN" : branch === "HCM" ? "TC2" : "Khác"}
                    </span>
                    <span className="truncate">{campaign.name}</span>
                  </div>
                  <span className="shrink-0 font-bold text-amber-100">{formatVnd(campaign.spend)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
