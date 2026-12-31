"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  TrendingUp,
  Sliders,
  Clock,
  DollarSign,
  Eye,
  MousePointer2,
  Loader2,
  RefreshCw,
  Plus,
  Play,
  Pause,
  AlertTriangle,
  CheckCircle,
  Info,
  Layers,
  ChevronRight,
  Database,
  Dot,
} from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  PieChart,
  Pie,
  Cell,
  Legend as RechartsLegend,
} from "recharts";
import { cn } from "@/lib/utils";

interface AdAccount {
  id: string;
  name: string;
  status: string;
  balance: number;
  currency?: string;
  fbAccountId?: string | null;
  hasToken?: boolean;
}

interface Campaign {
  id: string;
  adAccountId: string;
  name: string;
  status: string;
  budgetType: string;
  budget: number;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  revenue: number;
  cpa: number;
  roas: number;
  adAccount: AdAccount;
  campaignRules: {
    rule: {
      id: string;
      name: string;
    };
  }[];
}

interface Schedule {
  id: string;
  time: string;
  name: string;
  description: string | null;
  action: string;
  enabled: boolean;
}

interface Alert {
  id: string;
  type: string;
  title: string;
  message: string;
  createdAt: string;
}

interface Log {
  id: string;
  time: string;
  action: string;
  target: string;
  status: string;
  message: string;
}

interface Rule {
  id: string;
  name: string;
  status: boolean;
}

type TimeRange = "24h" | "7d" | "30d";

interface ChartDataPoint {
  label: string;
  Spend: number;
  Revenue: number;
  ROAS: number;
}

interface DashboardDeltas {
  spendPct: number | null;
  revenuePct: number | null;
  roasPct: number | null;
  cpaPct: number | null;
}

interface DashboardClientProps {
  initialAdAccounts: AdAccount[];
  initialCampaigns: Campaign[];
  initialSchedules: Schedule[];
  initialAlerts: Alert[];
  initialLogs: Log[];
  allRules: Rule[];
  initialAnalytics: {
    points: ChartDataPoint[];
    deltas: DashboardDeltas;
  };
  isLiveMode: boolean;
  userRole: string;
  usdToVndRate?: number;
}

const PIE_COLORS = ["#3b82f6", "#10b981", "#8b5cf6", "#ec4899", "#f59e0b", "#06b6d4"];

function DeltaText({
  pct,
  invertGood = false,
}: {
  pct: number | null;
  invertGood?: boolean;
}) {
  if (pct === null) {
    return (
      <p className="text-[10px] text-slate-500 font-medium mt-1">
        Đang thu thập mốc so sánh hôm qua
      </p>
    );
  }
  const isPositive = pct >= 0;
  const isGood = invertGood ? !isPositive : isPositive;
  return (
    <p
      className={cn(
        "text-[10px] font-bold mt-1 flex items-center",
        isGood ? "text-emerald-400" : "text-rose-400"
      )}
    >
      {isPositive ? "▲" : "▼"} {Math.abs(pct)}%{" "}
      <span className="text-slate-500 font-normal ml-1">so với hôm qua</span>
    </p>
  );
}

export default function DashboardClient({
  initialAdAccounts,
  initialCampaigns,
  initialSchedules,
  initialAlerts,
  initialLogs,
  allRules,
  initialAnalytics,
  isLiveMode,
  userRole,
  usdToVndRate = 25500,
}: DashboardClientProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();

  const [campaigns, setCampaigns] = useState<Campaign[]>(initialCampaigns);
  const [schedules, setSchedules] = useState<Schedule[]>(initialSchedules);
  const [alerts, setAlerts] = useState<Alert[]>(initialAlerts);
  const [logs, setLogs] = useState<Log[]>(initialLogs);

  const [chartRange, setChartRange] = useState<TimeRange>("24h");
  const [chartPoints, setChartPoints] = useState<ChartDataPoint[]>(initialAnalytics.points);
  const [deltas, setDeltas] = useState<DashboardDeltas>(initialAnalytics.deltas);
  const [loadingChart, setLoadingChart] = useState(false);

  const [ticking, setTicking] = useState(false);

  const isViewer = userRole === "VIEWER";
  const isAdmin = userRole === "ADMIN";

  async function handleChangeRange(nextRange: TimeRange) {
    setChartRange(nextRange);
    setLoadingChart(true);
    try {
      const res = await fetch(`/api/analytics/snapshots?range=${nextRange}`);
      if (res.ok) {
        const data = await res.json();
        setChartPoints(data.points || []);
        if (data.deltas) setDeltas(data.deltas);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingChart(false);
    }
  }

  // Actions — Đồng bộ live bằng Meta Graph Batch API (20 TK/request, không gọi simulator/tick tuần tự gây timeout)
  async function handleRefresh() {
    if (ticking) return;
    setTicking(true);
    try {
      const listRes = await fetch("/api/facebook/sync-all");
      if (listRes.ok) {
        const listData = await listRes.json().catch(() => ({}));
        const accounts: Array<{ id: string }> = Array.isArray(listData.accounts)
          ? listData.accounts
          : [];

        const BATCH_SIZE = 20;
        for (let i = 0; i < accounts.length; i += BATCH_SIZE) {
          const batch = accounts.slice(i, i + BATCH_SIZE);
          await fetch("/api/facebook/sync-all", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              adAccountIds: batch.map((a) => a.id),
              datePreset: "today",
            }),
          }).catch(() => {});
        }
      }

      const [freshCampRes, freshAlertsRes, freshLogsRes, freshSnapRes] = await Promise.all([
        fetch("/api/campaigns"),
        fetch("/api/alerts?limit=10"),
        fetch("/api/logs?limit=10"),
        fetch(`/api/analytics/snapshots?range=${chartRange}`),
      ]);

      if (freshCampRes.ok) {
        setCampaigns(await freshCampRes.json());
      }
      if (freshAlertsRes.ok) {
        setAlerts(await freshAlertsRes.json());
      }
      if (freshLogsRes.ok) {
        setLogs(await freshLogsRes.json());
      }
      if (freshSnapRes.ok) {
        const snapData = await freshSnapRes.json();
        setChartPoints(snapData.points || []);
        if (snapData.deltas) setDeltas(snapData.deltas);
      }

      startTransition(() => {
        router.refresh();
      });
    } catch (err) {
      console.error(err);
    } finally {
      setTicking(false);
    }
  }

  async function handleToggleSchedule(scheduleId: string, enabled: boolean) {
    if (isViewer) return;
    // Optimistic
    setSchedules((prev) =>
      prev.map((s) => (s.id === scheduleId ? { ...s, enabled } : s))
    );

    try {
      await fetch("/api/schedules", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: scheduleId, enabled }),
      });
    } catch (err) {
      console.error(err);
    }
  }

  async function handleToggleCampaign(campaignId: string, currentStatus: string) {
    if (isViewer) return;
    const nextStatus = currentStatus === "ACTIVE" ? "PAUSED" : "ACTIVE";
    // Optimistic
    setCampaigns((prev) =>
      prev.map((c) => (c.id === campaignId ? { ...c, status: nextStatus } : c))
    );

    try {
      await fetch(`/api/campaigns/${campaignId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
    } catch (err) {
      console.error(err);
    }
  }

  // Chuẩn hóa tiền tệ USD -> VND thống nhất theo tỷ giá động trong AppSettings
  const toVnd = (amount: number, currency?: string) =>
    (currency || "VND").toUpperCase() === "USD" ? Math.round(amount * usdToVndRate) : amount;

  // Aggregate stats (quy đổi toàn bộ về VNĐ)
  const totalSpend = campaigns.reduce(
    (sum, c) => sum + (c.status === "ACTIVE" ? toVnd(c.spend, c.adAccount?.currency) : 0),
    0
  );
  const totalRevenue = campaigns.reduce(
    (sum, c) => sum + (c.status === "ACTIVE" ? toVnd(c.revenue, c.adAccount?.currency) : 0),
    0
  );
  const totalConversions = campaigns.reduce((sum, c) => sum + (c.status === "ACTIVE" ? c.conversions : 0), 0);

  const avgRoas = totalSpend > 0 ? parseFloat((totalRevenue / totalSpend).toFixed(2)) : 0;
  const avgCpa = totalConversions > 0 ? Math.round(totalSpend / totalConversions) : 0;

  const activeCampaignsCount = campaigns.filter((c) => c.status === "ACTIVE").length;
  const totalCampaignsCount = campaigns.length;
  const activePercent = totalCampaignsCount > 0 ? Math.round((activeCampaignsCount / totalCampaignsCount) * 100) : 0;

  // Chart Data preparation
  // Donut chart: budget allocation (quy đổi về VNĐ)
  const budgetData = campaigns.map((c) => ({
    name: c.name.replace("CBO - ", ""),
    value: toVnd(c.budget, c.adAccount?.currency),
  }));
  const totalBudget = campaigns.reduce((sum, c) => sum + toVnd(c.budget, c.adAccount?.currency), 0);

  // Line chart: ưu tiên dữ liệu snapshot thật từ PostgreSQL, fallback tỉ lệ nếu DB chưa có bản ghi lịch sử nào
  const fallbackChartData: ChartDataPoint[] = [
    { label: "00:00", Spend: Math.round(totalSpend * 0.05), Revenue: Math.round(totalRevenue * 0.04), ROAS: avgRoas },
    { label: "06:00", Spend: Math.round(totalSpend * 0.2), Revenue: Math.round(totalRevenue * 0.22), ROAS: avgRoas },
    { label: "12:00", Spend: Math.round(totalSpend * 0.5), Revenue: Math.round(totalRevenue * 0.52), ROAS: avgRoas },
    { label: "18:00", Spend: Math.round(totalSpend * 0.8), Revenue: Math.round(totalRevenue * 0.82), ROAS: avgRoas },
    { label: "Hiện tại", Spend: totalSpend, Revenue: totalRevenue, ROAS: avgRoas },
  ];
  const displayChartData = chartPoints.length > 0 ? chartPoints : fallbackChartData;
  const connectedApiAccounts = initialAdAccounts.filter((a) => a.hasToken && a.fbAccountId).length;
  const lastSyncText =
    logs.length > 0
      ? new Date(logs[0].time).toLocaleString("vi-VN", {
          hour: "2-digit",
          minute: "2-digit",
          day: "2-digit",
          month: "2-digit",
        })
      : "Chưa ghi nhận";

  if (totalCampaignsCount === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-6 bg-[#131a26] border border-slate-800 rounded-2xl">
        <Database className="w-16 h-16 text-blue-500 mb-4 animate-bounce" />
        <h2 className="text-xl font-bold text-white mb-2">Hệ thống chưa có dữ liệu</h2>
        <p className="text-sm text-slate-400 max-w-md mb-6">
          {isAdmin
            ? "Chưa có chiến dịch nào được đồng bộ. Vui lòng vào Cài đặt để kết nối tài khoản quảng cáo Facebook (BM) và đồng bộ dữ liệu thật."
            : "Hệ thống chưa có chiến dịch nào. Vui lòng liên hệ Quản trị viên (ADMIN) để kết nối tài khoản quảng cáo Facebook."}
        </p>
        {isAdmin && (
          <button
            onClick={() => router.push("/settings")}
            className="flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-xl transition-all shadow-lg shadow-blue-500/20 cursor-pointer"
          >
            <Plus className="w-5 h-5" />
            Kết nối Facebook Ads ngay
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Action header bar */}
      <div className="flex items-center justify-between flex-wrap gap-4 bg-[#131a26] p-4 rounded-2xl border border-slate-800">
        <div>
          <h1 className="text-lg font-bold text-white">Bảng điều khiển tối ưu hóa</h1>
          <p className="text-xs text-slate-400">Thời gian thực · Quy tắc chạy tự động</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={handleRefresh}
            disabled={ticking}
            className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-xl transition-all border border-slate-700 disabled:opacity-50"
          >
            {ticking ? (
              <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
            ) : (
              <RefreshCw className="w-4 h-4 text-blue-500" />
            )}
            Làm mới dữ liệu
          </button>
          {!isViewer && (
            <button
              onClick={() => router.push("/rules")}
              className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl transition-all shadow-md shadow-blue-600/10"
            >
              <Plus className="w-4 h-4" />
              Tạo quy tắc mới
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Chi tiêu */}
        <div className="bg-[#131a26] p-5 rounded-2xl border border-slate-800 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between mb-4">
            <span className="text-xs font-semibold text-slate-400">Chi tiêu hôm nay</span>
            <div className="p-2 bg-blue-950/40 rounded-xl border border-blue-900/60 text-blue-400">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xl font-black text-white">{totalSpend.toLocaleString()} đ</p>
          <DeltaText pct={deltas.spendPct} />
        </div>

        {/* Doanh thu */}
        <div className="bg-[#131a26] p-5 rounded-2xl border border-slate-800 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between mb-4">
            <span className="text-xs font-semibold text-slate-400">Doanh thu hôm nay</span>
            <div className="p-2 bg-emerald-950/40 rounded-xl border border-emerald-900/60 text-emerald-400">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xl font-black text-white">{totalRevenue.toLocaleString()} đ</p>
          <DeltaText pct={deltas.revenuePct} />
        </div>

        {/* ROAS */}
        <div className="bg-[#131a26] p-5 rounded-2xl border border-slate-800 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between mb-4">
            <span className="text-xs font-semibold text-slate-400">ROAS trung bình</span>
            <div className="p-2 bg-indigo-950/40 rounded-xl border border-indigo-900/60 text-indigo-400">
              <Sliders className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xl font-black text-white">{avgRoas}x</p>
          <DeltaText pct={deltas.roasPct} />
        </div>

        {/* CPA */}
        <div className="bg-[#131a26] p-5 rounded-2xl border border-slate-800 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between mb-4">
            <span className="text-xs font-semibold text-slate-400">CPA trung bình</span>
            <div className="p-2 bg-amber-950/40 rounded-xl border border-amber-900/60 text-amber-400">
              <MousePointer2 className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xl font-black text-white">{avgCpa.toLocaleString()} đ</p>
          <DeltaText pct={deltas.cpaPct} invertGood />
        </div>

        {/* Radial Campaign Status Card */}
        <div className="bg-[#131a26] p-4 rounded-2xl border border-slate-800 shadow-sm flex items-center justify-between gap-2">
          <div className="space-y-1">
            <span className="text-[10px] font-bold text-slate-500 uppercase">Chiến dịch đang chạy</span>
            <p className="text-2xl font-black text-white">
              {activeCampaignsCount} <span className="text-sm font-medium text-slate-500">/ {totalCampaignsCount}</span>
            </p>
            <p className="text-[10px] text-emerald-400 font-bold">{activePercent}% đang hoạt động</p>
          </div>
          <div className="relative w-16 h-16 flex-shrink-0">
            {/* Simple simulated circle SVG */}
            <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
              <path
                className="text-slate-800"
                strokeWidth="4"
                stroke="currentColor"
                fill="none"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              />
              <path
                className="text-blue-500 transition-all duration-500"
                strokeDasharray={`${activePercent}, 100`}
                strokeWidth="4"
                strokeLinecap="round"
                stroke="currentColor"
                fill="none"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-slate-200">
              {activePercent}%
            </div>
          </div>
        </div>
      </div>

      {/* Middle Grid: Campaigns Table (Left) + System Schedule & Alerts (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Active Campaigns Table (Left - 2cols on lg) */}
        <div className="bg-[#131a26] rounded-2xl border border-slate-800 overflow-hidden lg:col-span-2 shadow-sm flex flex-col">
          <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">Chiến dịch đang chạy</h2>
            <span className="text-[10px] px-2 py-0.5 bg-slate-800 text-slate-400 rounded-lg">Thời gian thực</span>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-800 text-slate-500 font-semibold uppercase tracking-wider text-[10px] bg-slate-900/30">
                  <th className="px-4 py-3.5">Chiến dịch</th>
                  <th className="px-3 py-3.5 text-center">Trạng thái</th>
                  <th className="px-3 py-3.5 text-right">Ngân sách</th>
                  <th className="px-3 py-3.5 text-right">Chi tiêu hôm nay</th>
                  <th className="px-3 py-3.5 text-right">CPA</th>
                  <th className="px-3 py-3.5 text-right">ROAS</th>
                  <th className="px-4 py-3.5">Quy tắc áp dụng</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-medium">
                {campaigns.map((c) => {
                  const pct = c.budget > 0 ? Math.min(Math.round((c.spend / c.budget) * 100), 100) : 0;
                  const appliedRule = c.campaignRules[0]?.rule?.name ?? "Giữ nguyên";

                  return (
                    <tr key={c.id} className="hover:bg-slate-800/20 transition-all">
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          {/* Simulated Facebook Icon */}
                          <div className="w-6 h-6 rounded-md bg-blue-600 flex items-center justify-center text-white font-black text-sm shrink-0 shadow-sm select-none">
                            f
                          </div>
                          <div className="min-w-0">
                            <p className="text-slate-200 truncate font-semibold">{c.name}</p>
                            <p className="text-[10px] text-slate-500 font-normal truncate">
                              {c.adAccount.name}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3.5 text-center">
                        <span
                          title="Đang tạm khóa thao tác bật/tắt chiến dịch (Chế độ chỉ đọc)"
                          className={cn(
                            "inline-block px-2 py-0.5 rounded-full text-[10px] font-bold shadow-sm select-none",
                            c.status === "ACTIVE"
                              ? "bg-emerald-950/60 text-emerald-400 border border-emerald-900"
                              : "bg-rose-950/60 text-rose-400 border border-rose-900"
                          )}
                        >
                          {c.status === "ACTIVE" ? "Đang chạy" : "Đã tắt"}
                        </span>
                      </td>
                      <td className="px-3 py-3.5 text-right text-slate-300 tabular-nums">
                        {Math.round(toVnd(c.budget, c.adAccount?.currency)).toLocaleString()} đ
                        <span className="block text-[9px] text-slate-500 font-normal">Ngày</span>
                      </td>
                      <td className="px-3 py-3.5 text-right text-slate-300">
                        <span className="tabular-nums font-bold">
                          {Math.round(toVnd(c.spend, c.adAccount?.currency)).toLocaleString()} đ
                        </span>
                        <div className="flex items-center justify-end gap-1.5 mt-1">
                          <div className="w-12 h-1.5 bg-slate-800 rounded-full overflow-hidden shrink-0">
                            <div
                              className={cn(
                                "h-full rounded-full transition-all duration-500",
                                pct > 90 ? "bg-rose-500" : pct > 75 ? "bg-amber-500" : "bg-blue-500"
                              )}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[9px] text-slate-500 font-normal tabular-nums">{pct}%</span>
                        </div>
                      </td>
                      <td className="px-3 py-3.5 text-right text-slate-300 tabular-nums">
                        {c.cpa > 0 ? `${Math.round(toVnd(c.cpa, c.adAccount?.currency)).toLocaleString()} đ` : "-"}
                      </td>
                      <td className="px-3 py-3.5 text-right tabular-nums">
                        {c.roas > 0 ? (
                          <span
                            className={cn(
                              "px-1.5 py-0.5 rounded font-bold text-[10px]",
                              c.roas >= 3
                                ? "bg-emerald-950/60 text-emerald-400"
                                : c.roas >= 2
                                ? "bg-blue-950/60 text-blue-400"
                                : "bg-rose-950/60 text-rose-400"
                            )}
                          >
                            {c.roas}x
                          </span>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="text-slate-400 font-medium truncate max-w-[120px] block">
                          {appliedRule}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right column: Schedules & Alerts */}
        <div className="space-y-6">
          {/* Schedules card */}
          <div className="bg-[#131a26] p-5 rounded-2xl border border-slate-800 shadow-sm flex flex-col">
            <div className="flex items-center justify-between mb-4 border-b border-slate-800 pb-3">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-blue-400" />
                Lịch trình hệ thống
              </h2>
              <button
                onClick={() => router.push("/schedules")}
                className="text-[10px] text-blue-500 hover:underline font-semibold"
              >
                Xem tất cả
              </button>
            </div>
            <div className="space-y-3">
              {schedules.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between p-2.5 bg-slate-900/40 rounded-xl border border-slate-800"
                >
                  <div>
                    <span className="text-xs font-black text-blue-400 tabular-nums block">{s.time}</span>
                    <span className="text-xs font-bold text-slate-200 mt-0.5 block">{s.name}</span>
                    <span className="text-[10px] text-slate-500 mt-0.5 block">{s.description}</span>
                  </div>
                  <button
                    onClick={() => handleToggleSchedule(s.id, !s.enabled)}
                    disabled={isViewer}
                    className={cn(
                      "w-8 h-4 rounded-full transition-all relative",
                      s.enabled ? "bg-blue-600" : "bg-slate-700"
                    )}
                  >
                    <span
                      className={cn(
                        "w-3 h-3 bg-white rounded-full absolute top-0.5 transition-all",
                        s.enabled ? "right-0.5" : "left-0.5"
                      )}
                    />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Alerts card */}
          <div className="bg-[#131a26] p-5 rounded-2xl border border-slate-800 shadow-sm flex flex-col">
            <div className="flex items-center justify-between mb-4 border-b border-slate-800 pb-3">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-500" />
                Cảnh báo khẩn cấp
              </h2>
              <button
                onClick={() => router.push("/alerts")}
                className="text-[10px] text-blue-500 hover:underline font-semibold"
              >
                Xem tất cả
              </button>
            </div>
            <div className="space-y-2.5 max-h-48 overflow-y-auto pr-1">
              {alerts.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-6 text-slate-500">
                  <CheckCircle className="w-8 h-8 text-emerald-500 mb-2 opacity-60" />
                  <p className="text-xs">Không có cảnh báo hoạt động</p>
                </div>
              ) : (
                alerts.map((a) => {
                  const typeStyles =
                    a.type === "DANGER"
                      ? "bg-rose-950/20 border-rose-950 text-rose-300"
                      : a.type === "WARNING"
                      ? "bg-amber-950/20 border-amber-950 text-amber-300"
                      : "bg-blue-950/20 border-blue-950 text-blue-300";

                  const dotColor =
                    a.type === "DANGER"
                      ? "bg-rose-500"
                      : a.type === "WARNING"
                      ? "bg-amber-500"
                      : "bg-blue-500";

                  const ageMin = Math.max(
                    1,
                    Math.round((Date.now() - new Date(a.createdAt).getTime()) / 60000)
                  );
                  const relativeTime = ageMin < 60 ? `${ageMin} phút trước` : `${Math.floor(ageMin / 60)} giờ trước`;

                  return (
                    <div
                      key={a.id}
                      className={cn(
                        "flex items-start gap-2.5 p-2.5 rounded-xl border text-[11px]",
                        typeStyles
                      )}
                    >
                      <span className={cn("w-2 h-2 rounded-full mt-1.5 shrink-0 animate-pulse", dotColor)} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-bold text-slate-200">{a.title}</p>
                          <span className="text-[9px] text-slate-500 font-normal shrink-0">{relativeTime}</span>
                        </div>
                        <p className="mt-0.5 leading-relaxed text-slate-300">{a.message}</p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Grid: Line Chart (Left) + Pie Chart (Center) + Stats/Logs (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Performance Line Chart */}
        <div className="bg-[#131a26] p-5 rounded-2xl border border-slate-800 shadow-sm flex flex-col lg:col-span-2">
          <div className="flex items-center justify-between flex-wrap gap-3 mb-4 border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                Biểu đồ hiệu quả theo thời gian
                {loadingChart && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />}
              </h2>
              <p className="text-[10px] text-slate-500 mt-0.5">
                {chartPoints.length > 0
                  ? `Dữ liệu lịch sử thực tế (${chartPoints.length} mốc ghi nhận)`
                  : "Tiến độ chi tiêu & doanh thu"}
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex rounded-xl bg-slate-900 p-0.5 border border-slate-800 text-[10px] font-semibold">
                {(
                  [
                    { key: "24h", text: "24 giờ" },
                    { key: "7d", text: "7 ngày" },
                    { key: "30d", text: "30 ngày" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleChangeRange(item.key)}
                    className={cn(
                      "px-2.5 py-1 rounded-lg transition-colors",
                      chartRange === item.key
                        ? "bg-blue-600 text-white"
                        : "text-slate-400 hover:text-slate-200"
                    )}
                  >
                    {item.text}
                  </button>
                ))}
              </div>
              <span className="inline-flex items-center gap-1 text-[10px] text-blue-400 font-bold bg-blue-950/40 border border-blue-900/60 px-2 py-0.5 rounded-lg">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                Chi tiêu
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-bold bg-emerald-950/40 border border-emerald-900/60 px-2 py-0.5 rounded-lg">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Doanh thu
              </span>
            </div>
          </div>

          <div className="flex-1 min-h-[200px]">
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={displayChartData} margin={{ top: 10, right: 5, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 9, fill: "#64748b" }} tickLine={false} axisLine={false} />
                <YAxis
                  tick={{ fontSize: 9, fill: "#64748b" }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${(v / 1000000).toFixed(1)}M`}
                />
                <RechartsTooltip
                  formatter={(val: any, name: any) => [
                    `${Number(val || 0).toLocaleString("vi-VN")} đ`,
                    String(name),
                  ]}
                  contentStyle={{ backgroundColor: "#131a26", borderColor: "#1f2937", borderRadius: 8, fontSize: 11 }}
                  itemStyle={{ color: "#cbd5e1" }}
                  labelStyle={{ fontWeight: "bold", color: "#f8fafc" }}
                />
                <Line type="monotone" dataKey="Spend" name="Chi tiêu" stroke="#3b82f6" strokeWidth={2.5} dot={false} />
                <Line type="monotone" dataKey="Revenue" name="Doanh thu" stroke="#10b981" strokeWidth={2.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Budget Pie allocation */}
        <div className="bg-[#131a26] p-5 rounded-2xl border border-slate-800 shadow-sm flex flex-col justify-between">
          <div className="border-b border-slate-800 pb-3">
            <h2 className="text-sm font-bold text-white">Phân bổ ngân sách</h2>
            <p className="text-[10px] text-slate-500 mt-0.5">Tổng ngân sách: {totalBudget.toLocaleString()} đ / ngày</p>
          </div>

          <div className="flex-1 min-h-[160px] flex items-center justify-center relative">
            <ResponsiveContainer width="100%" height={160}>
              <PieChart>
                <Pie
                  data={budgetData}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={70}
                  paddingAngle={2}
                  dataKey="value"
                >
                  {budgetData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <RechartsTooltip
                  formatter={(val: any) => [`${Number(val || 0).toLocaleString()} đ`, "Ngân sách"]}
                  contentStyle={{ backgroundColor: "#131a26", borderColor: "#1f2937", borderRadius: 8, fontSize: 11 }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center select-none pointer-events-none mt-2">
              <span className="text-[9px] text-slate-500 uppercase tracking-widest">Tổng cộng</span>
              <span className="text-xs font-black text-white">{(totalBudget / 1000000).toFixed(1)}M đ</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-[9px] text-slate-400 pt-2 border-t border-slate-800/60">
            {budgetData.map((entry, index) => {
              const pct = totalBudget > 0 ? Math.round((entry.value / totalBudget) * 100) : 0;
              return (
                <div key={entry.name} className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: PIE_COLORS[index % PIE_COLORS.length] }}
                  />
                  <span className="truncate flex-1">{entry.name}</span>
                  <span className="font-bold text-slate-200 tabular-nums text-right shrink-0">{pct}%</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* System Status and System logs (Bottom Wide Row) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* System status dashboard details */}
        <div className="bg-[#131a26] p-5 rounded-2xl border border-slate-800 shadow-sm flex flex-col justify-between">
          <div className="border-b border-slate-800 pb-3 mb-4">
            <h2 className="text-sm font-bold text-white">Trạng thái hệ thống</h2>
            <p className="text-[10px] text-slate-500 mt-0.5">Tham số hoạt động</p>
          </div>

          <div className="space-y-3.5 flex-1">
            <div className="flex items-center justify-between text-xs border-b border-slate-800/60 pb-2">
              <span className="text-slate-400">Quy tắc đang chạy</span>
              <span className="font-bold text-white tabular-nums">{allRules.filter((r) => r.status).length} quy tắc</span>
            </div>
            <div className="flex items-center justify-between text-xs border-b border-slate-800/60 pb-2">
              <span className="text-slate-400">Chiến dịch được quản lý</span>
              <span className="font-bold text-white tabular-nums">{totalCampaignsCount} chiến dịch</span>
            </div>
            <div className="flex items-center justify-between text-xs border-b border-slate-800/60 pb-2">
              <span className="text-slate-400">Tài khoản kết nối</span>
              <span className="font-bold text-white tabular-nums">{initialAdAccounts.length} BM</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Chế độ vận hành</span>
              <span
                className={cn(
                  "inline-flex items-center gap-1 font-bold",
                  isLiveMode ? "text-emerald-400" : "text-blue-400"
                )}
              >
                <span
                  className={cn(
                    "w-1.5 h-1.5 rounded-full",
                    isLiveMode ? "bg-emerald-400" : "bg-blue-400"
                  )}
                />
                {isLiveMode
                  ? `Live API (${connectedApiAccounts} BM)`
                  : `Giả lập (${connectedApiAccounts} BM có API)`}
              </span>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-800/60 flex items-center justify-between text-[10px] text-slate-500">
            <span>Hoạt động gần nhất:</span>
            <span className="font-bold text-slate-300">{lastSyncText}</span>
          </div>
        </div>

        {/* System Logs List (2cols wide) */}
        <div className="bg-[#131a26] rounded-2xl border border-slate-800 overflow-hidden lg:col-span-2 shadow-sm flex flex-col">
          <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">Nhật ký hệ thống gần đây</h2>
            <button
              onClick={() => router.push("/logs")}
              className="text-[10px] text-blue-500 hover:underline font-semibold"
            >
              Xem tất cả nhật ký
            </button>
          </div>

          <div className="divide-y divide-slate-800/60 overflow-y-auto max-h-48 pr-1">
            {logs.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-6">Chưa có nhật ký hoạt động</p>
            ) : (
              logs.map((l) => (
                <div key={l.id} className="px-5 py-3 hover:bg-slate-800/10 flex items-center justify-between gap-4 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-blue-400 tabular-nums">
                        {new Date(l.time).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}
                      </span>
                      <span className="font-bold text-slate-300">{l.action}</span>
                      <span className="text-[10px] bg-slate-800 px-1.5 py-0.5 rounded text-slate-400 font-normal shrink-0">
                        {l.target}
                      </span>
                    </div>
                    <p className="text-slate-400 text-[10px] mt-1 truncate">{l.message}</p>
                  </div>
                  <span
                    className={cn(
                      "px-2 py-0.5 rounded-full text-[9px] font-bold shrink-0",
                      l.status === "SUCCESS"
                        ? "bg-emerald-950/60 text-emerald-400 border border-emerald-900"
                        : "bg-rose-950/60 text-rose-400 border border-rose-900"
                    )}
                  >
                    {l.status === "SUCCESS" ? "Thành công" : "Lỗi"}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
