"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import {
  Activity,
  CreditCard,
  RefreshCw,
  Send,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Users,
  Rocket,
  Flame,
  Eye,
  X,
  Image as ImageIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface UnhealthyAccount {
  id: string;
  fbAccountId: string;
  name: string;
  fbAccountStatus: number;
  statusLabel: string;
  severity: "ok" | "warning" | "danger";
  balance: number;
  currency: string;
}

interface ScoredCampaign {
  id: string;
  name: string;
  adAccountName: string;
  staffName: string;
  branch: "HN" | "HCM" | "OTHER";
  spend: number;
  messagingConversations: number;
  conversions: number;
  cpa: number;
  frequency: number;
  ctr: number;
  cpm: number;
  score: number;
  grade: "A" | "B" | "C" | "D";
  gradeLabel: string;
  actionHint: string;
  reasons: string[];
}

interface AdCreativeItem {
  id: string;
  name: string;
  effectiveStatus: string;
  thumbnailUrl: string | null;
  spend: number;
  impressions: number;
  clicks: number;
  frequency: number;
  ctr: number;
  cpm: number;
  messagingConversations: number;
  conversions: number;
  cpa: number;
  verdict: "WINNER" | "FATIGUED" | "WARNING" | "NORMAL";
  verdictLabel: string;
}

function formatVnd(n: number): string {
  return Math.round(n || 0).toLocaleString("vi-VN") + " đ";
}

function getGradeBadgeStyle(grade: "A" | "B" | "C" | "D"): string {
  switch (grade) {
    case "A":
      return "bg-emerald-500/20 text-emerald-300 border-emerald-500/40";
    case "B":
      return "bg-blue-500/20 text-blue-300 border-blue-500/40";
    case "C":
      return "bg-amber-500/20 text-amber-300 border-amber-500/40";
    case "D":
      return "bg-rose-500/20 text-rose-300 border-rose-500/40";
  }
}

export default function HealthMonitorPanel() {
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [totalAccounts, setTotalAccounts] = useState(0);
  const [staffList, setStaffList] = useState<string[]>([]);
  const [unhealthyAccounts, setUnhealthyAccounts] = useState<UnhealthyAccount[]>([]);
  const [campaigns, setCampaigns] = useState<ScoredCampaign[]>([]);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Filters
  const [staffFilter, setStaffFilter] = useState<string>("all");
  const [branchFilter, setBranchFilter] = useState<string>("all");
  const [gradeFilter, setGradeFilter] = useState<string>("all");

  // Ad-Level Creative Fatigue Modal
  const [inspectingCamp, setInspectingCamp] = useState<ScoredCampaign | null>(null);
  const [loadingAds, setLoadingAds] = useState(false);
  const [adItems, setAdItems] = useState<AdCreativeItem[]>([]);
  const [adError, setAdError] = useState<string | null>(null);

  async function handleInspectAds(camp: ScoredCampaign) {
    setInspectingCamp(camp);
    setLoadingAds(true);
    setAdItems([]);
    setAdError(null);
    try {
      const res = await fetch(`/api/campaigns/${encodeURIComponent(camp.id)}/ads`);
      const d = await res.json();
      if (!res.ok || !d.success) {
        setAdError(d.error || "Không thể tải danh sách bài quảng cáo.");
      } else {
        setAdItems(Array.isArray(d.ads) ? d.ads : []);
      }
    } catch {
      setAdError("Lỗi kết nối khi tải bài quảng cáo.");
    } finally {
      setLoadingAds(false);
    }
  }

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/health-scan");
      if (res.ok) {
        const d = await res.json();
        setTotalAccounts(d.totalAccounts || 0);
        setStaffList(Array.isArray(d.staffList) ? d.staffList : []);
        setUnhealthyAccounts(Array.isArray(d.unhealthyAccounts) ? d.unhealthyAccounts : []);
        setCampaigns(Array.isArray(d.campaignHealthList) ? d.campaignHealthList : []);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSnapshot();
    const onSynced = () => loadSnapshot();
    window.addEventListener("autoads:synced", onSynced);
    return () => window.removeEventListener("autoads:synced", onSynced);
  }, [loadSnapshot]);

  async function handleLiveScan(sendTelegram: boolean) {
    setScanning(true);
    setNotice(null);
    try {
      const res = await fetch("/api/health-scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sendTelegram }),
      });
      const d = await res.json();
      if (!res.ok || !d.ok) {
        setNotice({ type: "error", text: d.error || "Không thể quét sức khỏe tài khoản." });
        return;
      }
      setTotalAccounts(d.totalAccounts || 0);
      setStaffList(Array.isArray(d.staffList) ? d.staffList : []);
      setUnhealthyAccounts(Array.isArray(d.unhealthyAccounts) ? d.unhealthyAccounts : []);
      setCampaigns(Array.isArray(d.campaignHealthList) ? d.campaignHealthList : []);
      setNotice({
        type: "success",
        text: `Đã quét trực tiếp ${d.checkedAccounts} TKQC trên Facebook: ${d.unhealthyAccounts?.length || 0} TKQC lỗi & ${d.campaignHealthList?.length || 0} chiến dịch đã chấm điểm.${
          sendTelegram
            ? d.telegramSent > 0
              ? " Đã gửi cảnh báo sang Telegram!"
              : " (Không có lỗi mới hoặc chưa bật Telegram)."
            : ""
        }`,
      });
    } catch {
      setNotice({ type: "error", text: "Lỗi kết nối khi quét sức khỏe tài khoản." });
    } finally {
      setScanning(false);
    }
  }

  // Danh sách nhân sự có mặt trong chiến dịch + hồ sơ
  const allStaffOptions = useMemo(() => {
    const set = new Set<string>(staffList);
    for (const c of campaigns) {
      if (c.staffName) set.add(c.staffName);
    }
    return Array.from(set);
  }, [staffList, campaigns]);

  // Lọc theo Nhân sự + Cơ sở trước (để đếm số lượng từng hạng A/B/C/D theo đúng nhân sự đang chọn)
  const scopedByStaffAndBranch = useMemo(() => {
    return campaigns.filter((c) => {
      if (staffFilter !== "all" && c.staffName !== staffFilter) return false;
      if (branchFilter !== "all" && c.branch !== branchFilter) return false;
      return true;
    });
  }, [campaigns, staffFilter, branchFilter]);

  const gradeCounts = useMemo(() => {
    const counts = { A: 0, B: 0, C: 0, D: 0 };
    for (const c of scopedByStaffAndBranch) {
      counts[c.grade]++;
    }
    return counts;
  }, [scopedByStaffAndBranch]);

  const visibleCampaigns = useMemo(() => {
    return scopedByStaffAndBranch.filter((c) => {
      if (gradeFilter !== "all" && c.grade !== gradeFilter) return false;
      return true;
    });
  }, [scopedByStaffAndBranch, gradeFilter]);

  return (
    <div className="mb-6 rounded-2xl border border-slate-800 bg-[#1e293b]/60 p-5 shadow-xl backdrop-blur-md space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">
              Chấm điểm Sức khỏe Chiến dịch (A/B/C/D) &amp; TKQC
            </h2>
            <p className="text-xs text-slate-400">
              Tự động chấm điểm theo CP/BĐTT, Tần suất (Frequency), CTR, CPM • Lọc theo từng nhân sự • Tự quét 09:00 &amp; 15:00 → Telegram.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleLiveScan(false)}
            disabled={scanning}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", scanning && "animate-spin")} />
            Quét sức khỏe ngay
          </button>

          <button
            type="button"
            onClick={() => handleLiveScan(true)}
            disabled={scanning}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 text-xs font-semibold text-sky-300 hover:bg-sky-500/20 disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" />
            Quét &amp; Gửi Telegram
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={cn(
            "flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs",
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

      {/* Khung cảnh báo TKQC lỗi (nếu có) */}
      {!loading && unhealthyAccounts.length > 0 && (
        <div className="rounded-xl border border-rose-800/60 bg-rose-950/30 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-rose-300">
              <CreditCard className="h-4 w-4" />
              Cảnh báo {unhealthyAccounts.length}/{totalAccounts} TKQC gặp sự cố thanh toán / vô hiệu hóa
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {unhealthyAccounts.map((acc) => (
              <div
                key={acc.fbAccountId}
                className="flex items-center justify-between gap-2 rounded-lg border border-rose-900/60 bg-slate-950/70 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-white">{acc.name}</p>
                  <p className="text-[10px] font-mono text-slate-400">{acc.fbAccountId}</p>
                </div>
                <span className="shrink-0 rounded bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                  {acc.statusLabel}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bộ lọc theo Nhân sự + Cơ sở + 4 thẻ điểm A/B/C/D */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Lọc nhân sự */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 mr-1">
              <Users className="h-3.5 w-3.5 text-blue-400" />
              Nhân sự:
            </span>
            <button
              type="button"
              onClick={() => setStaffFilter("all")}
              className={cn(
                "rounded-lg border px-2.5 py-1 text-xs font-semibold transition",
                staffFilter === "all"
                  ? "border-blue-500 bg-blue-600 text-white"
                  : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
              )}
            >
              Tất cả
            </button>
            {allStaffOptions.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStaffFilter(st)}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-xs font-semibold transition",
                  staffFilter === st
                    ? "border-blue-500 bg-blue-600 text-white"
                    : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
                )}
              >
                {st}
              </button>
            ))}
          </div>

          {/* Lọc cơ sở */}
          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white focus:border-blue-500 focus:outline-none"
          >
            <option value="all">Mọi cơ sở</option>
            <option value="HN">Hà Nội (HN)</option>
            <option value="HCM">TP.HCM (TC2)</option>
          </select>
        </div>

        {/* 4 thẻ hạng A / B / C / D (click để lọc nhanh) */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {(
            [
              { key: "A", title: "Hạng A • Nên Scale", count: gradeCounts.A, icon: Rocket, cls: "border-emerald-500/40 bg-emerald-950/30 text-emerald-300" },
              { key: "B", title: "Hạng B • Khỏe mạnh", count: gradeCounts.B, icon: CheckCircle2, cls: "border-blue-500/40 bg-blue-950/30 text-blue-300" },
              { key: "C", title: "Hạng C • Sắp mỏi", count: gradeCounts.C, icon: Flame, cls: "border-amber-500/40 bg-amber-950/30 text-amber-300" },
              { key: "D", title: "Hạng D • Cần xử lý", count: gradeCounts.D, icon: AlertTriangle, cls: "border-rose-500/40 bg-rose-950/30 text-rose-300" },
            ] as const
          ).map((g) => {
            const Icon = g.icon;
            const active = gradeFilter === g.key;
            return (
              <button
                key={g.key}
                type="button"
                onClick={() => setGradeFilter(active ? "all" : g.key)}
                className={cn(
                  "flex items-center justify-between rounded-xl border p-3 text-left transition",
                  g.cls,
                  active && "ring-2 ring-white/60 scale-[1.01]"
                )}
              >
                <div>
                  <p className="text-[11px] font-bold">{g.title}</p>
                  <p className="mt-0.5 text-xl font-black text-white">{g.count}</p>
                </div>
                <Icon className="h-5 w-5 opacity-80" />
              </button>
            );
          })}
        </div>
      </div>

      {/* Bảng chi tiết sức khỏe chiến dịch */}
      {loading ? (
        <div className="py-10 text-center text-xs text-slate-400">
          <Loader2 className="mx-auto mb-1.5 h-5 w-5 animate-spin text-blue-400" />
          Đang chấm điểm sức khỏe chiến dịch...
        </div>
      ) : visibleCampaigns.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 py-10 text-center text-xs text-slate-400">
          Không có chiến dịch nào phát sinh chi tiêu (&gt; 50k) khớp bộ lọc hiện tại.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/60">
          <table className="w-full min-w-[960px] text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-900/90 text-[11px] uppercase tracking-wider text-slate-300">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Hạng</th>
                <th className="px-3 py-2.5 font-semibold">Chiến dịch</th>
                <th className="px-2.5 py-2.5 font-semibold">Nhân sự</th>
                <th className="px-2.5 py-2.5 text-right font-semibold">Chi tiêu</th>
                <th className="px-2.5 py-2.5 text-right font-semibold">BĐTT</th>
                <th className="px-2.5 py-2.5 text-right font-semibold">CP/BĐTT</th>
                <th className="px-2.5 py-2.5 text-right font-semibold">Freq</th>
                <th className="px-2.5 py-2.5 text-right font-semibold">CTR</th>
                <th className="px-2.5 py-2.5 text-right font-semibold">CPM</th>
                <th className="px-3 py-2.5 font-semibold">Chẩn đoán &amp; Gợi ý</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {visibleCampaigns.slice(0, 60).map((c) => (
                <tr key={c.id} className="hover:bg-slate-900/70">
                  <td className="px-3 py-2.5">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold whitespace-nowrap",
                        getGradeBadgeStyle(c.grade)
                      )}
                    >
                      {c.grade} ({c.score})
                    </span>
                  </td>
                  <td className="px-3 py-2.5 max-w-[260px]">
                    <p className="truncate font-semibold text-white" title={c.name}>
                      {c.name}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {c.adAccountName} {c.branch !== "OTHER" ? `• ${c.branch === "HN" ? "HN" : "TC2"}` : ""}
                    </p>
                  </td>
                  <td className="px-2.5 py-2.5 font-semibold text-slate-200 whitespace-nowrap">
                    {c.staffName}
                  </td>
                  <td className="px-2.5 py-2.5 text-right font-bold text-white whitespace-nowrap">
                    {formatVnd(c.spend)}
                  </td>
                  <td className="px-2.5 py-2.5 text-right font-bold text-emerald-400">
                    {c.conversions}
                  </td>
                  <td className="px-2.5 py-2.5 text-right font-medium text-amber-300 whitespace-nowrap">
                    {c.cpa > 0 ? formatVnd(c.cpa) : "—"}
                  </td>
                  <td
                    className={cn(
                      "px-2.5 py-2.5 text-right font-bold",
                      c.frequency >= 3.5
                        ? "text-rose-400"
                        : c.frequency >= 2.5
                        ? "text-amber-300"
                        : "text-slate-200"
                    )}
                  >
                    {c.frequency > 0 ? c.frequency.toFixed(2) : "—"}
                  </td>
                  <td
                    className={cn(
                      "px-2.5 py-2.5 text-right font-medium",
                      c.ctr >= 2.5 ? "text-emerald-400" : c.ctr > 0 && c.ctr < 1 ? "text-rose-400" : "text-slate-300"
                    )}
                  >
                    {c.ctr > 0 ? `${c.ctr.toFixed(2)}%` : "—"}
                  </td>
                  <td className="px-2.5 py-2.5 text-right text-slate-300 whitespace-nowrap">
                    {c.cpm > 0 ? formatVnd(c.cpm) : "—"}
                  </td>
                  <td className="px-3 py-2.5 text-[11px] text-slate-300 max-w-[230px]">
                    <p className="font-medium text-slate-200">{c.reasons.join(" · ")}</p>
                    <p className="text-[10px] text-slate-500">{c.actionHint}</p>
                    <button
                      type="button"
                      onClick={() => handleInspectAds(c)}
                      className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-indigo-500/40 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold text-indigo-300 hover:bg-indigo-500/20 cursor-pointer"
                    >
                      <Eye className="h-3 w-3" />
                      Soi bài QC (7 ngày)
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Soi chi tiết cấp độ Bài quảng cáo (Ad-Level Creative Fatigue) */}
      {inspectingCamp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setInspectingCamp(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[85vh] overflow-hidden rounded-2xl border border-slate-700 bg-[#0f172a] shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-bold text-white">
                  Soi Creative cấp Bài quảng cáo (7 ngày gần nhất)
                </h3>
                <p className="truncate text-xs text-slate-400 mt-0.5">
                  {inspectingCamp.name} · {inspectingCamp.adAccountName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingCamp(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-3">
              {loadingAds ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  <Loader2 className="mx-auto mb-2 h-6 w-6 animate-spin text-indigo-400" />
                  Đang kéo danh sách bài quảng cáo &amp; thumbnail từ Facebook...
                </div>
              ) : adError ? (
                <div className="rounded-xl border border-rose-800 bg-rose-950/40 p-4 text-xs text-rose-300">
                  {adError}
                </div>
              ) : adItems.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Không tìm thấy bài quảng cáo nào trong chiến dịch này.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {adItems.map((ad) => {
                    const badgeCls =
                      ad.verdict === "FATIGUED"
                        ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                        : ad.verdict === "WARNING"
                        ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                        : ad.verdict === "WINNER"
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                        : "border-slate-700 bg-slate-800/60 text-slate-300";

                    return (
                      <div
                        key={ad.id}
                        className="flex flex-col sm:flex-row items-start sm:items-center gap-3.5 rounded-xl border border-slate-800 bg-slate-900/70 p-3"
                      >
                        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-slate-700 bg-slate-950 flex items-center justify-center">
                          {ad.thumbnailUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={ad.thumbnailUrl}
                              alt={ad.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <ImageIcon className="h-5 w-5 text-slate-600" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-xs font-bold text-white" title={ad.name}>
                              {ad.name}
                            </p>
                            <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-bold", badgeCls)}>
                              {ad.verdictLabel}
                            </span>
                            <span className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[9px] text-slate-400">
                              {ad.effectiveStatus}
                            </span>
                          </div>

                          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-[11px] pt-1">
                            <div>
                              <span className="text-slate-500 block text-[9px]">Chi tiêu 7d</span>
                              <span className="font-bold text-white">{formatVnd(ad.spend)}</span>
                            </div>
                            <div>
                              <span className="text-slate-500 block text-[9px]">MSG / BĐTT</span>
                              <span className="font-bold text-emerald-400">
                                {ad.messagingConversations} / {ad.conversions}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500 block text-[9px]">CP/BĐTT</span>
                              <span className="font-semibold text-amber-300">
                                {ad.cpa > 0 ? formatVnd(ad.cpa) : "—"}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500 block text-[9px]">Frequency</span>
                              <span
                                className={cn(
                                  "font-bold",
                                  ad.frequency >= 3.5
                                    ? "text-rose-400"
                                    : ad.frequency >= 2.2
                                    ? "text-amber-300"
                                    : "text-slate-200"
                                )}
                              >
                                {ad.frequency > 0 ? ad.frequency.toFixed(2) : "—"}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500 block text-[9px]">CTR</span>
                              <span className="font-semibold text-slate-200">
                                {ad.ctr > 0 ? `${ad.ctr.toFixed(2)}%` : "—"}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500 block text-[9px]">CPM</span>
                              <span className="font-semibold text-slate-300">
                                {ad.cpm > 0 ? formatVnd(ad.cpm) : "—"}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
