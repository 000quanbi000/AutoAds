"use client";

import { useState, useEffect } from "react";
import { DollarSign, Loader2, ArrowUpRight, TrendingUp, ShieldAlert, CheckCircle, Edit2, Check, X } from "lucide-react";
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip, Legend } from "recharts";
import { cn } from "@/lib/utils";

interface AdAccount {
  id: string;
  name: string;
  status: string;
  balance: number;
  currency: string;
}

interface Campaign {
  id: string;
  adAccountId: string;
  name: string;
  status: string;
  budget: number;
  spend: number;
}

const COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899", "#14b8a6", "#ef4444"];

export default function BudgetsClient() {
  const [accounts, setAccounts] = useState<AdAccount[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [editingBudget, setEditingBudget] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    fetchData();
  }, []);

  async function fetchData() {
    setLoading(true);
    try {
      const [accRes, campRes] = await Promise.all([
        fetch("/api/ad-accounts"),
        fetch("/api/campaigns"),
      ]);
      if (accRes.ok && campRes.ok) {
        const accData = await accRes.json();
        const campData = await campRes.json();
        setAccounts(accData);
        setCampaigns(campData);
      }
    } catch (err) {
      console.error("Failed to fetch budgets data:", err);
    } finally {
      setLoading(false);
    }
  }

  async function handleUpdateBudget(campaignId: string) {
    const amount = parseFloat(editingBudget);
    if (isNaN(amount) || amount <= 0) {
      alert("Vui lòng nhập ngân sách hợp lệ!");
      return;
    }

    try {
      const res = await fetch(`/api/campaigns/${campaignId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ budget: amount }),
      });
      if (res.ok) {
        setCampaigns((prev) =>
          prev.map((c) => (c.id === campaignId ? { ...c, budget: amount } : c))
        );
        setUpdatingId(null);
        setMessage("Cập nhật ngân sách chiến dịch thành công!");
        setTimeout(() => setMessage(null), 3000);
      }
    } catch (err) {
      console.error("Failed to update budget:", err);
    }
  }

  // Calculations
  const totalBalance = accounts.reduce((sum, a) => sum + (a.status === "ACTIVE" ? a.balance : 0), 0);
  const activeCampaigns = campaigns.filter((c) => c.status === "ACTIVE");
  const totalAllocatedBudget = activeCampaigns.reduce((sum, c) => sum + c.budget, 0);
  const totalSpendToday = activeCampaigns.reduce((sum, c) => sum + c.spend, 0);

  // Pie chart data
  const pieData = activeCampaigns.map((c) => ({
    name: c.name,
    value: c.budget,
  })).sort((a, b) => b.value - a.value);

  return (
    <div className="space-y-6 text-slate-100 max-w-5xl">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="p-2 bg-blue-500/10 border border-blue-500/20 rounded-xl text-blue-400">
          <DollarSign className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold">Phân bổ ngân sách</h1>
          <p className="text-xs text-slate-400">Xem phân bổ, số dư BM và cấu hình hạn mức chi tiêu</p>
        </div>
      </div>

      {message && (
        <div className="p-3 bg-emerald-950/30 border border-emerald-900/50 rounded-xl text-xs text-emerald-400 flex items-center gap-2">
          <CheckCircle className="w-4 h-4" />
          <span>{message}</span>
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
          <p className="text-xs text-slate-400">Đang tải cấu hình ngân sách...</p>
        </div>
      ) : (
        <>
          {/* Top Widgets */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-[#1e293b]/50 backdrop-blur-md rounded-2xl border border-slate-800 p-5">
              <p className="text-xs text-slate-400">Tổng ngân sách BM khả dụng</p>
              <h3 className="text-xl font-extrabold mt-1 text-slate-100">
                {totalBalance.toLocaleString("vi-VN")} đ
              </h3>
              <p className="text-[10px] text-slate-500 mt-2">Tổng từ các BM đang Hoạt động</p>
            </div>

            <div className="bg-[#1e293b]/50 backdrop-blur-md rounded-2xl border border-slate-800 p-5">
              <p className="text-xs text-slate-400">Ngân sách phân bổ / ngày</p>
              <h3 className="text-xl font-extrabold mt-1 text-blue-400">
                {totalAllocatedBudget.toLocaleString("vi-VN")} đ
              </h3>
              <div className="w-full bg-slate-950/50 rounded-full h-1.5 mt-3 border border-slate-900">
                <div
                  className="bg-blue-500 h-1.5 rounded-full"
                  style={{ width: `${Math.min(100, (totalAllocatedBudget / totalBalance) * 100)}%` }}
                />
              </div>
              <p className="text-[10px] text-slate-500 mt-2">
                Tương đương {((totalAllocatedBudget / totalBalance) * 100).toFixed(1)}% ngân sách khả dụng
              </p>
            </div>

            <div className="bg-[#1e293b]/50 backdrop-blur-md rounded-2xl border border-slate-800 p-5">
              <p className="text-xs text-slate-400">Đã chi tiêu hôm nay</p>
              <h3 className="text-xl font-extrabold mt-1 text-emerald-400">
                {totalSpendToday.toLocaleString("vi-VN")} đ
              </h3>
              <div className="w-full bg-slate-950/50 rounded-full h-1.5 mt-3 border border-slate-900">
                <div
                  className="bg-emerald-500 h-1.5 rounded-full"
                  style={{ width: `${Math.min(100, (totalSpendToday / totalAllocatedBudget) * 100)}%` }}
                />
              </div>
              <p className="text-[10px] text-slate-500 mt-2">
                Đã cắn {((totalSpendToday / totalAllocatedBudget) * 100).toFixed(1)}% ngân sách ngày
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Budgets allocation pie chart */}
            <div className="md:col-span-1 bg-[#1e293b]/50 backdrop-blur-md rounded-2xl border border-slate-800 p-5 flex flex-col justify-between">
              <div>
                <h3 className="font-semibold text-xs text-slate-200">Tỷ lệ phân bổ ngân sách</h3>
                <p className="text-[10px] text-slate-400 mt-0.5">Phần trăm chi tiêu phân chia cho các Campaign</p>
              </div>

              <div className="h-60 mt-4 flex items-center justify-center">
                {pieData.length === 0 ? (
                  <p className="text-xs text-slate-500">Chưa có chiến dịch hoạt động</p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieData}
                        cx="50%"
                        cy="50%"
                        innerRadius={50}
                        outerRadius={75}
                        paddingAngle={4}
                        dataKey="value"
                      >
                        {pieData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{ backgroundColor: "#1e293b", borderColor: "#334155" }}
                        itemStyle={{ color: "#f1f5f9" }}
                        formatter={(value: any) => [`${value.toLocaleString()} đ`, "Ngân sách"]}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>

              {/* Legends list */}
              <div className="space-y-1.5 max-h-28 overflow-y-auto pt-2">
                {pieData.slice(0, 5).map((entry, index) => (
                  <div key={entry.name} className="flex items-center justify-between text-[10px]">
                    <div className="flex items-center gap-1.5 truncate">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: COLORS[index % COLORS.length] }} />
                      <span className="text-slate-400 truncate">{entry.name}</span>
                    </div>
                    <span className="font-bold text-slate-200 ml-2">
                      {((entry.value / totalAllocatedBudget) * 100).toFixed(0)}%
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Campaign budget manager table */}
            <div className="md:col-span-2 bg-[#1e293b]/50 backdrop-blur-md rounded-2xl border border-slate-800 p-6">
              <h3 className="font-semibold text-xs text-slate-200 mb-4">Chi tiết ngân sách từng Chiến dịch</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800/80 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                      <th className="py-2.5">Chiến dịch</th>
                      <th className="py-2.5">Trạng thái</th>
                      <th className="py-2.5">Ngân sách / ngày</th>
                      <th className="py-2.5 text-right">Hành động</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/50">
                    {campaigns.map((c) => (
                      <tr key={c.id} className="text-xs hover:bg-slate-800/20 transition-colors">
                        <td className="py-3 font-semibold text-slate-200">{c.name}</td>
                        <td className="py-3">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[9px] font-bold",
                              c.status === "ACTIVE"
                                ? "bg-emerald-950/40 text-emerald-400 border border-emerald-900/30"
                                : "bg-slate-900/50 text-slate-500 border border-slate-800/60"
                            )}
                          >
                            {c.status === "ACTIVE" ? "Running" : "Paused"}
                          </span>
                        </td>
                        <td className="py-3">
                          {updatingId === c.id ? (
                            <input
                              type="number"
                              value={editingBudget}
                              onChange={(e) => setEditingBudget(e.target.value)}
                              className="w-28 bg-[#0f172a] border border-slate-800 rounded-lg px-2 py-1 text-xs text-slate-200 font-bold focus:outline-none focus:border-blue-500"
                            />
                          ) : (
                            <span className="font-bold text-slate-200">
                              {c.budget.toLocaleString("vi-VN")} đ
                            </span>
                          )}
                        </td>
                        <td className="py-3 text-right">
                          {updatingId === c.id ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => handleUpdateBudget(c.id)}
                                className="p-1 bg-blue-900/50 border border-blue-800 hover:bg-blue-600 rounded-lg text-blue-400 hover:text-white transition-colors cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => setUpdatingId(null)}
                                className="p-1 bg-slate-900/50 border border-slate-800 hover:bg-slate-800 rounded-lg text-slate-400 hover:text-white transition-colors cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => {
                                setUpdatingId(c.id);
                                setEditingBudget(c.budget.toString());
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-800 hover:bg-slate-800/80 rounded-xl text-[10px] text-slate-400 hover:text-white transition-all cursor-pointer font-medium"
                            >
                              <Edit2 className="w-3 h-3" />
                              Sửa
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
