"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  TrendingUp,
  Search,
  Filter,
  Sliders,
  DollarSign,
  Edit,
  Trash2,
  Check,
  X,
  Play,
  Pause,
  Plus,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface AdAccount {
  id: string;
  name: string;
}

interface Rule {
  id: string;
  name: string;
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

interface CampaignsClientProps {
  initialCampaigns: Campaign[];
  adAccounts: AdAccount[];
  allRules: Rule[];
  userRole: string;
}

export default function CampaignsClient({
  initialCampaigns,
  adAccounts,
  allRules,
  userRole,
}: CampaignsClientProps) {
  const router = useRouter();
  const [campaigns, setCampaigns] = useState<Campaign[]>(initialCampaigns);
  const [search, setSearch] = useState("");
  const [filterAccount, setFilterAccount] = useState("all");

  const [editingBudgetCampaignId, setEditingBudgetCampaignId] = useState<string | null>(null);
  const [editingBudgetValue, setEditingBudgetValue] = useState("");

  const isViewer = userRole === "VIEWER";

  // New Campaign Form State
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newAdAccountId, setNewAdAccountId] = useState(adAccounts[0]?.id || "");
  const [newBudget, setNewBudget] = useState("1000000");
  const [newRuleId, setNewRuleId] = useState("none");
  const [submitting, setSubmitting] = useState(false);

  async function handleCreateCampaign(e: React.FormEvent) {
    e.preventDefault();
    if (!newName || !newAdAccountId || !newBudget) return;

    setSubmitting(true);
    try {
      const res = await fetch("/api/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          adAccountId: newAdAccountId,
          budget: newBudget,
          ruleId: newRuleId,
        }),
      });
      if (res.ok) {
        const created = await res.json();
        setCampaigns((prev) => [created, ...prev]);
        setNewName("");
        setNewBudget("1000000");
        setNewRuleId("none");
        setShowAddForm(false);
      }
    } catch (err) {
      console.error("Failed to create campaign:", err);
    } finally {
      setSubmitting(false);
    }
  }

  // Actions
  async function handleToggleStatus(campaignId: string, currentStatus: string) {
    if (isViewer) return;
    const nextStatus = currentStatus === "ACTIVE" ? "PAUSED" : "ACTIVE";
    // Optimistic
    setCampaigns((prev) =>
      prev.map((c) => (c.id === campaignId ? { ...c, status: nextStatus } : c))
    );

    try {
      const res = await fetch(`/api/campaigns/${campaignId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) throw new Error();
    } catch {
      // Revert
      setCampaigns((prev) =>
        prev.map((c) => (c.id === campaignId ? { ...c, status: currentStatus } : c))
      );
    }
  }

  async function handleUpdateBudget(campaignId: string) {
    if (isViewer) return;
    const value = parseFloat(editingBudgetValue);
    if (isNaN(value) || value <= 0) return;

    try {
      const res = await fetch(`/api/campaigns/${campaignId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ budget: value }),
      });
      if (res.ok) {
        const updated = await res.json();
        setCampaigns((prev) =>
          prev.map((c) => (c.id === campaignId ? { ...c, budget: updated.budget } : c))
        );
        setEditingBudgetCampaignId(null);
      }
    } catch (err) {
      console.error(err);
    }
  }

  async function handleAssignRule(campaignId: string, ruleId: string) {
    if (isViewer) return;
    try {
      const ruleIds = ruleId === "none" ? [] : [ruleId];
      const res = await fetch(`/api/campaigns/${campaignId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ruleIds }),
      });
      if (res.ok) {
        const updated = await res.json();
        setCampaigns((prev) =>
          prev.map((c) =>
            c.id === campaignId ? { ...c, campaignRules: updated.campaignRules } : c
          )
        );
      }
    } catch (err) {
      console.error(err);
    }
  }

  async function handleDeleteCampaign(campaignId: string) {
    if (isViewer) return;
    if (!confirm("Xác nhận xóa chiến dịch quảng cáo này khỏi hệ thống?")) return;

    try {
      const res = await fetch(`/api/campaigns/${campaignId}`, { method: "DELETE" });
      if (res.ok) {
        setCampaigns((prev) => prev.filter((c) => c.id !== campaignId));
      }
    } catch (err) {
      console.error(err);
    }
  }

  // Filter logic
  const filteredCampaigns = campaigns.filter((c) => {
    const matchesSearch = c.name.toLowerCase().includes(search.toLowerCase());
    const matchesAccount = filterAccount === "all" || c.adAccountId === filterAccount;
    return matchesSearch && matchesAccount;
  });

  return (
    <div className="space-y-6">
      {/* Search and filter bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#131a26] p-4 rounded-2xl border border-slate-800">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input
            type="text"
            placeholder="Tìm kiếm chiến dịch..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-[#0b0f19] border border-slate-800 rounded-xl text-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 shrink-0">
            <Filter className="w-4 h-4 text-slate-500" />
            <span className="text-xs text-slate-400 font-bold">Lọc BM:</span>
          </div>
          <select
            value={filterAccount}
            onChange={(e) => setFilterAccount(e.target.value)}
            className="px-3 py-2 bg-[#0b0f19] border border-slate-800 rounded-xl text-slate-300 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
          >
            <option value="all">Tất cả tài khoản</option>
            {adAccounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name}
              </option>
            ))}
          </select>

          {!isViewer && (
            <button
              onClick={() => {
                setNewAdAccountId(adAccounts[0]?.id || "");
                setShowAddForm(!showAddForm);
              }}
              className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl transition-all shadow-md shadow-blue-600/10 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Thêm chiến dịch
            </button>
          )}
        </div>
      </div>

      {/* Add Campaign Form */}
      {showAddForm && (
        <div className="bg-[#1e293b]/50 backdrop-blur-md rounded-2xl border border-slate-800 p-6 max-w-xl animate-in fade-in slide-in-from-top-4 duration-200">
          <h2 className="font-bold text-sm mb-4 text-white">Thêm chiến dịch quảng cáo mới</h2>
          <form onSubmit={handleCreateCampaign} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[11px] text-slate-400 font-medium">Tài khoản quảng cáo (BM)</label>
                <select
                  required
                  value={newAdAccountId}
                  onChange={(e) => setNewAdAccountId(e.target.value)}
                  className="w-full bg-[#0b0f19] border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 font-semibold focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer"
                >
                  {adAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] text-slate-400 font-medium">Ngân sách ngày (VND)</label>
                <input
                  type="number"
                  required
                  min="10000"
                  value={newBudget}
                  onChange={(e) => setNewBudget(e.target.value)}
                  className="w-full bg-[#0b0f19] border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 font-semibold focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] text-slate-400 font-medium">Tên chiến dịch</label>
              <input
                type="text"
                required
                placeholder="Ví dụ: CBO - Remarketing 02"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full bg-[#0b0f19] border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 font-semibold placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] text-slate-400 font-medium">Quy tắc tự động áp dụng</label>
              <select
                value={newRuleId}
                onChange={(e) => setNewRuleId(e.target.value)}
                className="w-full bg-[#0b0f19] border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 font-semibold focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer"
              >
                <option value="none">Giữ nguyên (Không có quy tắc)</option>
                {allRules.map((rule) => (
                  <option key={rule.id} value={rule.id}>
                    {rule.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-4 py-2 border border-slate-800 hover:bg-slate-800/40 text-slate-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Tạo chiến dịch
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Campaigns list */}
      <div className="bg-[#131a26] border border-slate-800 rounded-2xl overflow-hidden shadow-sm">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-blue-500" />
            Danh sách chiến dịch quảng cáo
          </h2>
          <span className="text-[10px] text-slate-400">{filteredCampaigns.length} chiến dịch</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-800 text-slate-500 font-semibold uppercase tracking-wider text-[10px] bg-slate-900/30">
                <th className="px-5 py-4">Chiến dịch</th>
                <th className="px-3 py-4 text-center">Trạng thái</th>
                <th className="px-3 py-4 text-right">Ngân sách</th>
                <th className="px-3 py-4 text-right">Chi tiêu</th>
                <th className="px-3 py-4 text-right">CPA</th>
                <th className="px-3 py-4 text-right">ROAS</th>
                <th className="px-4 py-4">Quy tắc tự động gán</th>
                {!isViewer && <th className="px-5 py-4 text-center">Hành động</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-medium">
              {filteredCampaigns.map((c) => {
                const currentRuleId = c.campaignRules[0]?.rule?.id ?? "none";
                const isEditingBudget = editingBudgetCampaignId === c.id;

                return (
                  <tr key={c.id} className="hover:bg-slate-800/10 transition-colors">
                    {/* Name & Ad Account */}
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-xl bg-blue-600 flex items-center justify-center text-white font-black text-base shadow-md select-none shrink-0">
                          f
                        </div>
                        <div className="min-w-0">
                          <p className="text-slate-200 font-bold leading-tight">{c.name}</p>
                          <p className="text-[10px] text-slate-500 mt-1 font-normal">{c.adAccount.name}</p>
                        </div>
                      </div>
                    </td>

                    {/* Status Badge */}
                    <td className="px-3 py-4 text-center">
                      <button
                        onClick={() => handleToggleStatus(c.id, c.status)}
                        disabled={isViewer}
                        className={cn(
                          "px-2.5 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer disabled:cursor-default",
                          c.status === "ACTIVE"
                            ? "bg-emerald-950/60 text-emerald-400 border-emerald-900"
                            : "bg-rose-950/60 text-rose-400 border-rose-900"
                        )}
                      >
                        {c.status === "ACTIVE" ? "Đang chạy" : "Đã tắt"}
                      </button>
                    </td>

                    {/* Budget */}
                    <td className="px-3 py-4 text-right">
                      {isEditingBudget ? (
                        <div className="flex items-center justify-end gap-1.5">
                          <input
                            type="number"
                            value={editingBudgetValue}
                            onChange={(e) => setEditingBudgetValue(e.target.value)}
                            className="w-24 px-1.5 py-1 bg-[#0b0f19] border border-slate-700 rounded text-slate-200 text-xs font-bold text-right"
                          />
                          <button
                            onClick={() => handleUpdateBudget(c.id)}
                            className="p-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setEditingBudgetCampaignId(null)}
                            className="p-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-end gap-1.5 group/budget">
                          <span className="tabular-nums text-slate-300">{c.budget.toLocaleString()} đ</span>
                          {!isViewer && (
                            <button
                              onClick={() => {
                                setEditingBudgetCampaignId(c.id);
                                setEditingBudgetValue(String(c.budget));
                              }}
                              className="opacity-0 group-hover/budget:opacity-100 p-0.5 text-slate-500 hover:text-slate-300 transition-opacity"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                      <span className="block text-[9px] text-slate-500 font-normal">
                        {c.budgetType}
                      </span>
                    </td>

                    {/* Spend */}
                    <td className="px-3 py-4 text-right text-slate-300 tabular-nums">
                      {c.spend.toLocaleString()} đ
                    </td>

                    {/* CPA */}
                    <td className="px-3 py-4 text-right text-slate-300 tabular-nums">
                      {c.cpa > 0 ? `${c.cpa.toLocaleString()} đ` : "-"}
                    </td>

                    {/* ROAS */}
                    <td className="px-3 py-4 text-right">
                      {c.roas > 0 ? (
                        <span
                          className={cn(
                            "px-2 py-0.5 rounded font-bold text-[10px]",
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

                    {/* Rules Select dropdown */}
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-1.5">
                        <Sliders className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <select
                          value={currentRuleId}
                          onChange={(e) => handleAssignRule(c.id, e.target.value)}
                          disabled={isViewer}
                          className="bg-[#0b0f19] border border-slate-800 text-slate-300 rounded-lg py-1 px-1.5 max-w-[150px] truncate focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer disabled:cursor-default"
                        >
                          <option value="none">Giữ nguyên</option>
                          {allRules.map((rule) => (
                            <option key={rule.id} value={rule.id}>
                              {rule.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>

                    {/* Actions Column */}
                    {!isViewer && (
                      <td className="px-5 py-4 text-center">
                        <button
                          onClick={() => handleDeleteCampaign(c.id)}
                          className="p-1.5 text-slate-500 hover:text-red-500 hover:bg-red-950/20 rounded-lg transition-colors"
                          title="Xóa chiến dịch"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
