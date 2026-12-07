"use client";

import { useState, useEffect, useMemo } from "react";
import {
  BarChart3,
  Loader2,
  Download,
  FileSpreadsheet,
  Search,
  X,
  RefreshCw,
  MessageCircle,
  ShoppingBag,
  DollarSign,
  Filter,
  CheckCircle,
  AlertCircle,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from "recharts";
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
  budget: number;
  spend: number;
  impressions: number;
  clicks: number;
  messagingConversations: number;
  conversions: number;
  revenue: number;
  cpa: number;
  roas: number;
  adAccount?: AdAccount;
}

const DATE_PRESET_LABELS: Record<string, string> = {
  today: "Hôm nay",
  yesterday: "Hôm qua",
  last_7d: "7 ngày qua",
  last_30d: "30 ngày qua",
  this_month: "Tháng này",
  custom: "Tùy chỉnh ngày...",
};

/**
 * Chuẩn hóa chuỗi tiếng Việt để lọc từ khóa không phân biệt hoa/thường và có dấu/không dấu.
 */
function normalizeText(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .trim();
}

export default function ReportsClient() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);

  // Filter states
  const [keyword, setKeyword] = useState("");
  const [ownerFilter, setOwnerFilter] = useState("all");
  const [accountFilter, setAccountFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [onlyWithSpend, setOnlyWithSpend] = useState(false);

  // Sync Facebook states
  const todayIso = new Date().toISOString().slice(0, 10);
  const [datePreset, setDatePreset] = useState("today");
  const [customSince, setCustomSince] = useState(todayIso);
  const [customUntil, setCustomUntil] = useState(todayIso);
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState<{
    doneAccounts: number;
    totalAccounts: number;
    totalCampaigns: number;
  } | null>(null);
  const [syncNotice, setSyncNotice] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  useEffect(() => {
    fetchCampaigns();
    const onSynced = () => fetchCampaigns();
    window.addEventListener("autoads:synced", onSynced);
    return () => window.removeEventListener("autoads:synced", onSynced);
  }, []);

  async function fetchCampaigns() {
    setLoading(true);
    try {
      const res = await fetch("/api/campaigns");
      if (res.ok) {
        const data = await res.json();
        setCampaigns(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error("Failed to fetch campaigns for report:", err);
    } finally {
      setLoading(false);
    }
  }

  async function handleSyncFacebook() {
    if (datePreset === "custom" && (!customSince || !customUntil || customSince > customUntil)) {
      setSyncNotice({
        type: "error",
        text: "Vui lòng chọn khoảng ngày hợp lệ (Từ ngày phải nhỏ hơn hoặc bằng Đến ngày).",
      });
      return;
    }

    setSyncing(true);
    setSyncNotice(null);
    setSyncProgress(null);

    try {
      // 1. Lấy danh sách tài khoản Facebook cần đồng bộ (tôn trọng đúng bộ lọc Tài khoản & Nhân sự đang chọn!)
      let accountIdsToSync: string[] = [];
      if (accountFilter !== "all") {
        accountIdsToSync = [accountFilter];
      } else {
        const ownerQuery =
          ownerFilter !== "all" ? `?ownerId=${encodeURIComponent(ownerFilter)}` : "";
        const allRes = await fetch(`/api/facebook/sync-all${ownerQuery}`);
        const allData = await allRes.json();
        accountIdsToSync = (allData.accounts || []).map((a: { id: string }) => a.id);
      }

      if (accountIdsToSync.length === 0) {
        setSyncNotice({
          type: "error",
          text: "Chưa có tài khoản Facebook nào được kết nối để đồng bộ.",
        });
        return;
      }

      // 2. Chia lô 3 tài khoản/lượt, chạy tuần tự từng lô (mỗi lô gọi 3 TK song song -> an toàn tuyệt đối dưới Meta Rate Limit)
      const BATCH_SIZE = 3;
      const batches: string[][] = [];
      for (let i = 0; i < accountIdsToSync.length; i += BATCH_SIZE) {
        batches.push(accountIdsToSync.slice(i, i + BATCH_SIZE));
      }

      let doneAccounts = 0;
      let totalCampaigns = 0;
      const allErrors: string[] = [];

      setSyncProgress({
        doneAccounts: 0,
        totalAccounts: accountIdsToSync.length,
        totalCampaigns: 0,
      });

      const CONCURRENCY = 1;
      let batchIndex = 0;

      const worker = async () => {
        while (batchIndex < batches.length) {
          const currentBatch = batches[batchIndex++];
          try {
            const res = await fetch("/api/facebook/sync-all", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                adAccountIds: currentBatch,
                datePreset: datePreset === "custom" ? "today" : datePreset,
                ...(datePreset === "custom"
                  ? { since: customSince, until: customUntil }
                  : {}),
              }),
            });
            const data = await res.json();
            if (res.ok) {
              totalCampaigns += data.totalCampaigns || 0;
              if (Array.isArray(data.errors) && data.errors.length > 0) {
                allErrors.push(...data.errors);
              }
            } else {
              allErrors.push(data.error || "Lỗi đồng bộ 1 lô tài khoản");
            }
          } catch {
            allErrors.push("Lỗi kết nối mạng ở 1 lô tài khoản");
          }

          doneAccounts += currentBatch.length;
          setSyncProgress({
            doneAccounts: Math.min(doneAccounts, accountIdsToSync.length),
            totalAccounts: accountIdsToSync.length,
            totalCampaigns,
          });
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, batches.length) }, () => worker())
      );

      await fetchCampaigns();

      const rangeText =
        datePreset === "custom"
          ? `${customSince} → ${customUntil}`
          : DATE_PRESET_LABELS[datePreset] || datePreset;

      if (allErrors.length > 0 && totalCampaigns === 0) {
        setSyncNotice({
          type: "error",
          text: `Đồng bộ thất bại: ${allErrors.slice(0, 2).join(" | ")}`,
        });
      } else if (allErrors.length > 0) {
        setSyncNotice({
          type: "success",
          text: `Đã đồng bộ ${accountIdsToSync.length} TK (${totalCampaigns} chiến dịch, ${rangeText}). Lưu ý: ${allErrors.length} TK báo lỗi (${allErrors[0]}).`,
        });
      } else {
        setSyncNotice({
          type: "success",
          text: `Đồng bộ siêu tốc hoàn tất ${accountIdsToSync.length} tài khoản (${totalCampaigns} chiến dịch, khung ${rangeText})!`,
        });
      }
    } catch {
      setSyncNotice({ type: "error", text: "Lỗi kết nối khi đồng bộ dữ liệu Facebook." });
    } finally {
      setSyncing(false);
    }
  }

  // Danh sách nhân sự sở hữu BM (hiển thị cho Admin lọc theo từng nhân sự)
  const owners = useMemo(() => {
    const map = new Map<string, { id: string; label: string }>();
    for (const c of campaigns) {
      const owner = c.adAccount?.owner;
      if (owner?.id) {
        map.set(owner.id, {
          id: owner.id,
          label: owner.name || owner.email,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [campaigns]);

  // Danh sách tài khoản BM hiện có trong campaigns
  const adAccounts = useMemo(() => {
    const map = new Map<string, AdAccount>();
    for (const c of campaigns) {
      if (c.adAccount) {
        if (ownerFilter !== "all" && c.adAccount.ownerId !== ownerFilter) continue;
        map.set(c.adAccount.id, c.adAccount);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [campaigns, ownerFilter]);

  // Lọc chiến dịch theo từ khóa dịch vụ (hỗ trợ nhập nhiều từ khóa cách nhau bởi dấu phẩy), nhân sự, BM & trạng thái
  const filteredCampaigns = useMemo(() => {
    const rawTokens = keyword
      .split(",")
      .map((k) => normalizeText(k))
      .filter(Boolean);

    const matchedList = campaigns
      .filter((c) => {
        if (ownerFilter !== "all" && c.adAccount?.ownerId !== ownerFilter) return false;
        if (accountFilter !== "all" && c.adAccountId !== accountFilter) return false;
        if (statusFilter !== "all" && c.status !== statusFilter) return false;
        if (onlyWithSpend && c.spend <= 0) return false;

        if (rawTokens.length > 0) {
          const normalizedName = normalizeText(c.name);
          const matched = rawTokens.some((token) => normalizedName.includes(token));
          if (!matched) return false;
        }
        return true;
      })
      .sort((a, b) => b.spend - a.spend);

    // Khi Admin xem "Tất cả nhân sự" & "Tất cả tài khoản", tự khử trùng lặp nếu 2 nhân sự cùng kết nối chung 1 TK quảng cáo (fbCampaignId giống nhau)
    if (ownerFilter === "all" && accountFilter === "all") {
      const seenFbCamp = new Set<string>();
      return matchedList.filter((c) => {
        const idx = c.id.indexOf("_");
        const rawFbId = idx >= 0 ? c.id.slice(idx + 1) : c.id;
        const dedupeKey = `${c.adAccount?.fbAccountId || c.adAccountId}:${rawFbId}`;
        if (seenFbCamp.has(dedupeKey)) return false;
        seenFbCamp.add(dedupeKey);
        return true;
      });
    }

    return matchedList;
  }, [campaigns, keyword, ownerFilter, accountFilter, statusFilter, onlyWithSpend]);

  // Tổng hợp KPI theo đúng tập chiến dịch đang lọc
  const totalSpend = filteredCampaigns.reduce((sum, c) => sum + c.spend, 0);
  const totalMessages = filteredCampaigns.reduce(
    (sum, c) => sum + (c.messagingConversations || 0),
    0
  );
  const totalPurchases = filteredCampaigns.reduce((sum, c) => sum + (c.conversions || 0), 0);
  const totalImpressions = filteredCampaigns.reduce((sum, c) => sum + c.impressions, 0);
  const totalClicks = filteredCampaigns.reduce((sum, c) => sum + c.clicks, 0);

  const costPerMessage = totalMessages > 0 ? Math.round(totalSpend / totalMessages) : 0;
  const costPerPurchase = totalPurchases > 0 ? Math.round(totalSpend / totalPurchases) : 0;

  // Dữ liệu 2 biểu đồ cột (Top 8 chiến dịch theo Chi tiêu & theo Lượt bắt đầu trò chuyện)
  const topBySpend = [...filteredCampaigns]
    .filter((c) => c.spend > 0)
    .sort((a, b) => b.spend - a.spend)
    .slice(0, 8)
    .map((c) => ({
      name: c.name.length > 26 ? c.name.slice(0, 26) + "…" : c.name,
      fullName: c.name,
      spend: Math.round(c.spend),
    }));

  const topByMessages = [...filteredCampaigns]
    .filter((c) => (c.messagingConversations || 0) > 0)
    .sort((a, b) => (b.messagingConversations || 0) - (a.messagingConversations || 0))
    .slice(0, 8)
    .map((c) => ({
      name: c.name.length > 26 ? c.name.slice(0, 26) + "…" : c.name,
      fullName: c.name,
      messages: c.messagingConversations || 0,
    }));

  const handlePrint = () => {
    window.print();
  };

  const handleExportCsv = () => {
    if (filteredCampaigns.length === 0) return;

    const escapeCsv = (val: string | number) => {
      const str = String(val ?? "");
      if (str.includes(",") || str.includes('"') || str.includes("\n")) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const headers = [
      "Tài khoản quảng cáo",
      "Tên chiến dịch",
      "Trạng thái",
      "Tổng chi tiêu (VND)",
      "Lượt bắt đầu trò chuyện qua tin nhắn",
      "Chi phí / Tin nhắn (VND)",
      "Bắt đầu thanh toán",
      "Chi phí / BĐTT (VND)",
      "Hiển thị",
      "Lượt click",
    ];

    const rows = filteredCampaigns.map((c) => {
      const msgs = c.messagingConversations || 0;
      const buys = c.conversions || 0;
      const cpm = msgs > 0 ? Math.round(c.spend / msgs) : 0;
      const cpp = buys > 0 ? Math.round(c.spend / buys) : 0;
      return [
        escapeCsv(c.adAccount?.name || ""),
        escapeCsv(c.name),
        escapeCsv(c.status === "ACTIVE" ? "Đang chạy" : "Đã tắt"),
        Math.round(c.spend),
        msgs,
        cpm,
        buys,
        cpp,
        c.impressions,
        c.clicks,
      ];
    });

    // Thêm dòng tổng cộng ở cuối file CSV
    rows.push([
      escapeCsv("TỔNG CỘNG"),
      escapeCsv(keyword ? `Từ khóa: ${keyword}` : `${filteredCampaigns.length} chiến dịch`),
      "",
      Math.round(totalSpend),
      totalMessages,
      costPerMessage,
      totalPurchases,
      costPerPurchase,
      totalImpressions,
      totalClicks,
    ]);

    const csvContent =
      "\uFEFF" + [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const todayStr = new Date().toISOString().slice(0, 10);
    const slugKw = keyword
      ? `-${normalizeText(keyword).replace(/[^a-z0-9]+/g, "-").slice(0, 24)}`
      : "";
    link.href = url;
    link.download = `bao-cao-ads${slugKw}-${datePreset}-${todayStr}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 text-slate-100 max-w-6xl print:bg-white print:text-black">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-blue-500/10 border border-blue-500/20 rounded-xl text-blue-400">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold">Báo cáo quảng cáo theo dịch vụ</h1>
            <p className="text-xs text-slate-400">
              Đối chiếu Tổng chi tiêu, Lượt bắt đầu trò chuyện qua tin nhắn và Lượt bắt đầu thanh toán
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          <button
            onClick={handleExportCsv}
            disabled={filteredCampaigns.length === 0}
            className="flex items-center gap-2 px-3.5 py-2 bg-emerald-600/15 border border-emerald-500/30 hover:bg-emerald-600/25 text-emerald-400 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Xuất Excel (CSV)
          </button>
          <button
            onClick={handlePrint}
            className="flex items-center gap-2 px-3.5 py-2 border border-slate-800 hover:bg-slate-800/80 text-slate-300 hover:text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Xuất PDF / In
          </button>
        </div>
      </div>

      {/* Thanh lọc từ khóa dịch vụ & Đồng bộ khung thời gian Facebook */}
      <div className="bg-[#1e293b]/50 backdrop-blur-md rounded-2xl border border-slate-800 p-4 space-y-3 print:hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          {/* Ô lọc từ khóa dịch vụ */}
          <div className="lg:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Lọc từ khóa dịch vụ (VD: nâng mũi, cắt mí, hút mỡ...)"
              className="w-full pl-10 pr-9 py-2.5 bg-[#0f172a]/80 border border-slate-700 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500"
            />
            {keyword && (
              <button
                type="button"
                onClick={() => setKeyword("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                title="Xóa từ khóa lọc"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Lọc tài khoản quảng cáo */}
          <div className="lg:col-span-2">
            <select
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              className="w-full px-3 py-2.5 bg-[#0f172a]/80 border border-slate-700 rounded-xl text-xs text-slate-200 focus:outline-none focus:border-blue-500"
            >
              <option value="all">Tất cả tài khoản ({adAccounts.length})</option>
              {adAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
          </div>

          {/* Lọc trạng thái */}
          <div className="lg:col-span-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full px-3 py-2.5 bg-[#0f172a]/80 border border-slate-700 rounded-xl text-xs text-slate-200 focus:outline-none focus:border-blue-500"
            >
              <option value="all">Mọi trạng thái</option>
              <option value="ACTIVE">Đang chạy</option>
              <option value="PAUSED">Đã tắt</option>
            </select>
          </div>

          {/* Khung thời gian + Nút đồng bộ trực tiếp từ Facebook */}
          <div className="lg:col-span-3 flex gap-2">
            <select
              value={datePreset}
              onChange={(e) => setDatePreset(e.target.value)}
              className="flex-1 px-2.5 py-2.5 bg-[#0f172a]/80 border border-slate-700 rounded-xl text-xs text-slate-200 focus:outline-none focus:border-blue-500"
            >
              {Object.entries(DATE_PRESET_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => handleSyncFacebook()}
              disabled={syncing}
              className="flex items-center gap-1.5 px-3.5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-colors shrink-0 cursor-pointer"
              title="Kéo số liệu mới nhất từ Facebook Ads Manager theo khung thời gian đã chọn"
            >
              {syncing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              Đồng bộ FB
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between flex-wrap gap-2 pt-1 text-[11px] text-slate-400">
          <div className="flex items-center gap-3 flex-wrap">
            {owners.length > 0 && (
              <select
                value={ownerFilter}
                onChange={(e) => {
                  setOwnerFilter(e.target.value);
                  setAccountFilter("all");
                }}
                className="px-2.5 py-1 bg-[#0f172a]/80 border border-slate-700 rounded-lg text-[11px] text-slate-200 focus:outline-none focus:border-blue-500"
              >
                <option value="all">Tất cả nhân sự ({owners.length})</option>
                {owners.map((o) => (
                  <option key={o.id} value={o.id}>
                    Nhân sự: {o.label}
                  </option>
                ))}
              </select>
            )}
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyWithSpend}
                onChange={(e) => setOnlyWithSpend(e.target.checked)}
                className="rounded border-slate-600 bg-slate-900 text-blue-600"
              />
              <span>Chỉ hiện chiến dịch có phát sinh chi tiêu</span>
            </label>
            <span className="text-slate-500">
              Mẹo: Nhập nhiều từ khóa cách nhau bằng dấu phẩy <code className="text-slate-300">,</code> (không cần gõ dấu tiếng Việt)
            </span>
          </div>

          <span className="font-semibold text-blue-400">
            Đang hiển thị {filteredCampaigns.length} / {campaigns.length} chiến dịch
          </span>
        </div>

        {datePreset === "custom" && (
          <div className="flex items-center gap-2 flex-wrap pt-1 text-xs">
            <span className="text-slate-400">Từ ngày:</span>
            <input
              type="date"
              value={customSince}
              onChange={(e) => setCustomSince(e.target.value)}
              className="px-2.5 py-1.5 bg-[#0f172a]/80 border border-slate-700 rounded-lg text-xs text-slate-200 focus:outline-none focus:border-blue-500"
            />
            <span className="text-slate-400">Đến ngày:</span>
            <input
              type="date"
              value={customUntil}
              onChange={(e) => setCustomUntil(e.target.value)}
              className="px-2.5 py-1.5 bg-[#0f172a]/80 border border-slate-700 rounded-lg text-xs text-slate-200 focus:outline-none focus:border-blue-500"
            />
            <span className="text-[11px] text-slate-500">
              (Bấm nút <strong>Đồng bộ FB</strong> để kéo đúng khoảng ngày này)
            </span>
          </div>
        )}

        {syncing && syncProgress && (
          <div className="p-3 bg-blue-950/40 border border-blue-900/60 rounded-xl space-y-2">
            <div className="flex items-center justify-between text-xs text-blue-300 font-semibold">
              <span className="flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Đang đồng bộ song song {syncProgress.doneAccounts} / {syncProgress.totalAccounts}{" "}
                tài khoản ({syncProgress.totalCampaigns} chiến dịch)...
              </span>
              <span className="tabular-nums">
                {Math.round((syncProgress.doneAccounts / Math.max(syncProgress.totalAccounts, 1)) * 100)}%
              </span>
            </div>
            <div className="w-full h-2 bg-slate-900 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-500 transition-all duration-300 rounded-full"
                style={{
                  width: `${Math.round(
                    (syncProgress.doneAccounts / Math.max(syncProgress.totalAccounts, 1)) * 100
                  )}%`,
                }}
              />
            </div>
          </div>
        )}

        {syncNotice && (
          <div
            className={cn(
              "p-3 rounded-xl border text-xs flex items-center gap-2",
              syncNotice.type === "success"
                ? "bg-emerald-950/40 border-emerald-800 text-emerald-300"
                : "bg-rose-950/40 border-rose-800 text-rose-300"
            )}
          >
            {syncNotice.type === "success" ? (
              <CheckCircle className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{syncNotice.text}</span>
          </div>
        )}
      </div>

      {/* Header section for Printing only */}
      <div className="hidden print:block mb-6 border-b border-gray-300 pb-4">
        <h1 className="text-2xl font-bold text-gray-900">BÁO CÁO QUẢNG CÁO FACEBOOK ADS</h1>
        <p className="text-sm text-gray-600 mt-1">
          Ngày lập: {new Date().toLocaleDateString("vi-VN")} · Khung dữ liệu:{" "}
          {DATE_PRESET_LABELS[datePreset] || datePreset}
          {keyword ? ` · Từ khóa dịch vụ: "${keyword}"` : ""}
        </p>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
          <p className="text-xs text-slate-400">Đang tải báo cáo quảng cáo...</p>
        </div>
      ) : (
        <>
          {/* 4 KPI Cards chính khớp Trình quản lý quảng cáo */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 print:grid-cols-4 print:gap-2">
            {/* Tổng chi tiêu */}
            <div className="bg-[#1e293b]/50 backdrop-blur-md rounded-2xl border border-slate-800 p-5 print:bg-gray-100 print:border-gray-300">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs text-slate-400 font-medium print:text-gray-600">
                  Tổng chi tiêu
                </p>
                <div className="p-1.5 rounded-lg bg-blue-950/60 text-blue-400 print:hidden">
                  <DollarSign className="w-4 h-4" />
                </div>
              </div>
              <h3 className="text-xl font-black text-white tabular-nums print:text-gray-900">
                {Math.round(totalSpend).toLocaleString("vi-VN")} đ
              </h3>
              <p className="text-[10px] text-slate-500 mt-1">
                {DATE_PRESET_LABELS[datePreset]} · {filteredCampaigns.length} chiến dịch
              </p>
            </div>

            {/* Lượt bắt đầu trò chuyện qua tin nhắn */}
            <div className="bg-[#1e293b]/50 backdrop-blur-md rounded-2xl border border-slate-800 p-5 print:bg-gray-100 print:border-gray-300">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs text-slate-400 font-medium print:text-gray-600">
                  Lượt bắt đầu trò chuyện
                </p>
                <div className="p-1.5 rounded-lg bg-indigo-950/60 text-indigo-400 print:hidden">
                  <MessageCircle className="w-4 h-4" />
                </div>
              </div>
              <h3 className="text-xl font-black text-indigo-400 tabular-nums print:text-gray-900">
                {totalMessages.toLocaleString("vi-VN")}
              </h3>
              <p className="text-[10px] text-slate-400 mt-1 tabular-nums">
                Chi phí / tin nhắn:{" "}
                <strong className="text-slate-200 print:text-gray-900">
                  {costPerMessage > 0 ? `${costPerMessage.toLocaleString("vi-VN")} đ` : "—"}
                </strong>
              </p>
            </div>

            {/* Lượt mua */}
            <div className="bg-[#1e293b]/50 backdrop-blur-md rounded-2xl border border-slate-800 p-5 print:bg-gray-100 print:border-gray-300">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs text-slate-400 font-medium print:text-gray-600">Bắt đầu thanh toán</p>
                <div className="p-1.5 rounded-lg bg-emerald-950/60 text-emerald-400 print:hidden">
                  <ShoppingBag className="w-4 h-4" />
                </div>
              </div>
              <h3 className="text-xl font-black text-emerald-400 tabular-nums print:text-gray-900">
                {totalPurchases.toLocaleString("vi-VN")}
              </h3>
              <p className="text-[10px] text-slate-400 mt-1 tabular-nums">
                Chi phí / BĐTT:{" "}
                <strong className="text-slate-200 print:text-gray-900">
                  {costPerPurchase > 0 ? `${costPerPurchase.toLocaleString("vi-VN")} đ` : "—"}
                </strong>
              </p>
            </div>

            {/* Lưu lượng hiển thị & Clicks */}
            <div className="bg-[#1e293b]/50 backdrop-blur-md rounded-2xl border border-slate-800 p-5 print:bg-gray-100 print:border-gray-300">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs text-slate-400 font-medium print:text-gray-600">
                  Hiển thị &amp; Lượt click
                </p>
                <div className="p-1.5 rounded-lg bg-amber-950/60 text-amber-400 print:hidden">
                  <Filter className="w-4 h-4" />
                </div>
              </div>
              <h3 className="text-xl font-black text-amber-400 tabular-nums print:text-gray-900">
                {totalClicks.toLocaleString("vi-VN")}{" "}
                <span className="text-xs font-medium text-slate-400">clicks</span>
              </h3>
              <p className="text-[10px] text-slate-400 mt-1 tabular-nums">
                Hiển thị: {totalImpressions.toLocaleString("vi-VN")} · CTR:{" "}
                {totalImpressions > 0
                  ? `${((totalClicks / totalImpressions) * 100).toFixed(2)}%`
                  : "0%"}
              </p>
            </div>
          </div>

          {/* 2 Biểu đồ cột trực quan */}
          {(topBySpend.length > 0 || topByMessages.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 print:hidden">
              {/* Top Chi tiêu */}
              <div className="bg-[#1e293b]/50 backdrop-blur-md rounded-2xl border border-slate-800 p-5">
                <h2 className="font-bold text-sm text-white mb-4 flex items-center gap-2">
                  <DollarSign className="w-4 h-4 text-blue-400" />
                  Top chiến dịch theo Chi tiêu
                </h2>
                {topBySpend.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-12">
                    Chưa có chiến dịch phát sinh chi tiêu trong bộ lọc này
                  </p>
                ) : (
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={topBySpend}
                        layout="vertical"
                        margin={{ top: 0, right: 20, left: 10, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                        <XAxis
                          type="number"
                          tick={{ fill: "#94a3b8", fontSize: 10 }}
                          tickFormatter={(v) =>
                            v >= 1000000 ? `${(v / 1000000).toFixed(1)}M` : `${Math.round(v / 1000)}k`
                          }
                        />
                        <YAxis
                          type="category"
                          dataKey="name"
                          width={130}
                          tick={{ fill: "#cbd5e1", fontSize: 10 }}
                        />
                        <Tooltip
                          formatter={(val: any) => [
                            `${Number(val || 0).toLocaleString("vi-VN")} đ`,
                            "Chi tiêu",
                          ]}
                          contentStyle={{
                            backgroundColor: "#0f172a",
                            borderColor: "#334155",
                            borderRadius: 10,
                            fontSize: 11,
                          }}
                        />
                        <Bar dataKey="spend" radius={[0, 6, 6, 0]}>
                          {topBySpend.map((_, idx) => (
                            <Cell key={idx} fill={idx === 0 ? "#3b82f6" : "#60a5fa"} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              {/* Top Lượt bắt đầu trò chuyện */}
              <div className="bg-[#1e293b]/50 backdrop-blur-md rounded-2xl border border-slate-800 p-5">
                <h2 className="font-bold text-sm text-white mb-4 flex items-center gap-2">
                  <MessageCircle className="w-4 h-4 text-indigo-400" />
                  Top chiến dịch theo Lượt bắt đầu trò chuyện
                </h2>
                {topByMessages.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-12">
                    Chưa có lượt bắt đầu trò chuyện (bấm "Đồng bộ FB" để cập nhật)
                  </p>
                ) : (
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={topByMessages}
                        layout="vertical"
                        margin={{ top: 0, right: 20, left: 10, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                        <XAxis type="number" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                        <YAxis
                          type="category"
                          dataKey="name"
                          width={130}
                          tick={{ fill: "#cbd5e1", fontSize: 10 }}
                        />
                        <Tooltip
                          formatter={(val: any) => [
                            `${Number(val || 0).toLocaleString("vi-VN")} tin nhắn`,
                            "Bắt đầu trò chuyện",
                          ]}
                          contentStyle={{
                            backgroundColor: "#0f172a",
                            borderColor: "#334155",
                            borderRadius: 10,
                            fontSize: 11,
                          }}
                        />
                        <Bar dataKey="messages" radius={[0, 6, 6, 0]}>
                          {topByMessages.map((_, idx) => (
                            <Cell key={idx} fill={idx === 0 ? "#8b5cf6" : "#6366f1"} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Bảng báo cáo chi tiết */}
          <div className="bg-[#1e293b]/50 backdrop-blur-md rounded-2xl border border-slate-800 overflow-hidden print:bg-white print:border-gray-300">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between flex-wrap gap-2 print:border-gray-300">
              <h2 className="text-sm font-bold text-white print:text-gray-900">
                Chi tiết chiến dịch{" "}
                {keyword ? `— Từ khóa "${keyword}"` : ""}
              </h2>
              <span className="text-xs text-slate-400 print:text-gray-600">
                {filteredCampaigns.length} chiến dịch
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px] font-semibold bg-slate-900/40 print:bg-gray-100 print:text-gray-700 print:border-gray-300">
                    <th className="px-4 py-3">Chiến dịch</th>
                    <th className="px-3 py-3 text-center">Trạng thái</th>
                    <th className="px-3 py-3 text-right">Tổng chi tiêu</th>
                    <th className="px-3 py-3 text-right">Bắt đầu trò chuyện</th>
                    <th className="px-3 py-3 text-right">Chi phí / Tin nhắn</th>
                    <th className="px-3 py-3 text-right">Bắt đầu thanh toán</th>
                    <th className="px-3 py-3 text-right">Chi phí / BĐTT</th>
                    <th className="px-3 py-3 text-right">Clicks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 print:divide-gray-200">
                  {filteredCampaigns.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-12 text-center text-slate-500">
                        Không tìm thấy chiến dịch nào khớp với bộ lọc hiện tại.
                      </td>
                    </tr>
                  ) : (
                    filteredCampaigns.map((c) => {
                      const msgs = c.messagingConversations || 0;
                      const buys = c.conversions || 0;
                      const cpm = msgs > 0 ? Math.round(c.spend / msgs) : 0;
                      const cpp = buys > 0 ? Math.round(c.spend / buys) : 0;

                      return (
                        <tr
                          key={c.id}
                          className="hover:bg-slate-800/30 transition-colors print:hover:bg-transparent"
                        >
                          <td className="px-4 py-3 max-w-[280px]">
                            <p className="font-semibold text-slate-200 truncate print:text-gray-900" title={c.name}>
                              {c.name}
                            </p>
                            {c.adAccount?.name && (
                              <p className="text-[10px] text-slate-500 truncate">
                                {c.adAccount.name}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-3 text-center">
                            <span
                              className={cn(
                                "px-2 py-0.5 rounded-full text-[10px] font-bold",
                                c.status === "ACTIVE"
                                  ? "bg-emerald-950/60 text-emerald-400 border border-emerald-900 print:bg-green-100 print:text-green-800"
                                  : "bg-slate-800 text-slate-400 print:bg-gray-200 print:text-gray-700"
                              )}
                            >
                              {c.status === "ACTIVE" ? "Đang chạy" : "Đã tắt"}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right font-bold text-slate-100 tabular-nums print:text-gray-900">
                            {Math.round(c.spend).toLocaleString("vi-VN")} đ
                          </td>
                          <td className="px-3 py-3 text-right font-bold text-indigo-400 tabular-nums print:text-gray-900">
                            {msgs > 0 ? msgs.toLocaleString("vi-VN") : "0"}
                          </td>
                          <td className="px-3 py-3 text-right text-slate-300 tabular-nums print:text-gray-700">
                            {cpm > 0 ? `${cpm.toLocaleString("vi-VN")} đ` : "—"}
                          </td>
                          <td className="px-3 py-3 text-right font-bold text-emerald-400 tabular-nums print:text-gray-900">
                            {buys > 0 ? buys.toLocaleString("vi-VN") : "0"}
                          </td>
                          <td className="px-3 py-3 text-right text-slate-300 tabular-nums print:text-gray-700">
                            {cpp > 0 ? `${cpp.toLocaleString("vi-VN")} đ` : "—"}
                          </td>
                          <td className="px-3 py-3 text-right text-slate-400 tabular-nums print:text-gray-700">
                            {c.clicks.toLocaleString("vi-VN")}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {filteredCampaigns.length > 0 && (
                  <tfoot>
                    <tr className="bg-blue-950/30 border-t-2 border-blue-900/60 font-bold text-white print:bg-gray-200 print:text-gray-900 print:border-gray-400">
                      <td className="px-4 py-3.5" colSpan={2}>
                        TỔNG CỘNG ({filteredCampaigns.length} chiến dịch)
                      </td>
                      <td className="px-3 py-3.5 text-right tabular-nums">
                        {Math.round(totalSpend).toLocaleString("vi-VN")} đ
                      </td>
                      <td className="px-3 py-3.5 text-right text-indigo-300 tabular-nums print:text-gray-900">
                        {totalMessages.toLocaleString("vi-VN")}
                      </td>
                      <td className="px-3 py-3.5 text-right tabular-nums">
                        {costPerMessage > 0 ? `${costPerMessage.toLocaleString("vi-VN")} đ` : "—"}
                      </td>
                      <td className="px-3 py-3.5 text-right text-emerald-300 tabular-nums print:text-gray-900">
                        {totalPurchases.toLocaleString("vi-VN")}
                      </td>
                      <td className="px-3 py-3.5 text-right tabular-nums">
                        {costPerPurchase > 0 ? `${costPerPurchase.toLocaleString("vi-VN")} đ` : "—"}
                      </td>
                      <td className="px-3 py-3.5 text-right tabular-nums">
                        {totalClicks.toLocaleString("vi-VN")}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
