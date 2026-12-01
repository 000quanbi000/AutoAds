"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Sliders,
  Plus,
  Trash2,
  X,
  Play,
  Pause,
  AlertTriangle,
  ArrowRight,
  TrendingUp,
  Percent,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Campaign {
  id: string;
  name: string;
}

interface CampaignRule {
  campaign: Campaign;
}

interface Rule {
  id: string;
  name: string;
  status: boolean;
  triggerMetric: string;
  operator: string;
  value: number;
  action: string;
  actionValue: number | null;
  campaignRules: CampaignRule[];
}

interface RulesClientProps {
  initialRules: Rule[];
  userRole: string;
}

const METRIC_LABELS: Record<string, string> = {
  CPA: "CPA (Chi phí đơn)",
  ROAS: "ROAS (Hiệu quả ads)",
  SPEND: "Chi tiêu hôm nay",
  REVENUE: "Doanh thu hôm nay",
  CLICKS: "Lượt click",
  IMPRESSIONS: "Impressions",
};

const OPERATOR_LABELS: Record<string, string> = {
  GREATER_THAN: "Lớn hơn (>)",
  LESS_THAN: "Nhỏ hơn (<)",
  EQUAL: "Bằng (=)",
};

const ACTION_LABELS: Record<string, string> = {
  TURN_ON: "Bật quảng cáo",
  TURN_OFF: "Tắt quảng cáo",
  INCREASE_BUDGET: "Tăng ngân sách",
  DECREASE_BUDGET: "Giảm ngân sách",
  ALERT: "Gửi cảnh báo",
  AUTO_SCALE: "Tự động scale",
};

export default function RulesClient({ initialRules, userRole }: RulesClientProps) {
  const router = useRouter();
  const [rules, setRules] = useState<Rule[]>(initialRules);
  const [modalOpen, setModalOpen] = useState(false);

  // Form State
  const [name, setName] = useState("");
  const [triggerMetric, setTriggerMetric] = useState("CPA");
  const [operator, setOperator] = useState("GREATER_THAN");
  const [value, setValue] = useState("");
  const [action, setAction] = useState("TURN_OFF");
  const [actionValue, setActionValue] = useState("");

  const [saving, setSaving] = useState(false);

  const isViewer = userRole === "VIEWER";

  // Actions
  async function handleToggleRule(ruleId: string, currentStatus: boolean) {
    if (isViewer) return;
    const nextStatus = !currentStatus;
    // Optimistic
    setRules((prev) =>
      prev.map((r) => (r.id === ruleId ? { ...r, status: nextStatus } : r))
    );

    try {
      const res = await fetch(`/api/rules/${ruleId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) throw new Error();
    } catch {
      // Revert
      setRules((prev) =>
        prev.map((r) => (r.id === ruleId ? { ...r, status: currentStatus } : r))
      );
    }
  }

  async function handleDeleteRule(ruleId: string) {
    if (isViewer) return;
    if (!confirm("Bạn muốn xóa quy tắc tự động hóa này? Các chiến dịch đang gán sẽ trở về mặc định.")) return;

    try {
      const res = await fetch(`/api/rules/${ruleId}`, { method: "DELETE" });
      if (res.ok) {
        setRules((prev) => prev.filter((r) => r.id !== ruleId));
      }
    } catch (err) {
      console.error(err);
    }
  }

  async function handleCreateRule(e: React.FormEvent) {
    e.preventDefault();
    if (isViewer) return;
    if (!name || !value) return;

    setSaving(true);
    try {
      const payload = {
        name,
        triggerMetric,
        operator,
        value: parseFloat(value),
        action,
        actionValue: actionValue ? parseFloat(actionValue) : null,
      };

      const res = await fetch("/api/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const newRule = await res.json();
        setRules((prev) => [
          {
            ...newRule,
            campaignRules: [],
          },
          ...prev,
        ]);
        // Reset form
        setName("");
        setTriggerMetric("CPA");
        setOperator("GREATER_THAN");
        setValue("");
        setAction("TURN_OFF");
        setActionValue("");
        setModalOpen(false);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="flex items-center justify-between flex-wrap gap-4 bg-[#131a26] p-4 rounded-2xl border border-slate-800">
        <div>
          <h1 className="text-lg font-bold text-white">Quy tắc tự động</h1>
          <p className="text-xs text-slate-400">Thiết lập các quy tắc tối ưu hóa If/Then cho chiến dịch</p>
        </div>
        {!isViewer && (
          <button
            onClick={() => setModalOpen(true)}
            className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl transition-all shadow-md shadow-blue-600/10"
          >
            <Plus className="w-4 h-4" />
            Tạo quy tắc mới
          </button>
        )}
      </div>

      {/* Rules list */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {rules.map((rule) => {
          const actionText =
            rule.action === "INCREASE_BUDGET" || rule.action === "DECREASE_BUDGET"
              ? `${ACTION_LABELS[rule.action]} ${rule.actionValue || 0}%`
              : ACTION_LABELS[rule.action];

          const formattedThreshold =
            rule.triggerMetric === "CPA" ||
            rule.triggerMetric === "SPEND" ||
            rule.triggerMetric === "REVENUE"
              ? `${rule.value.toLocaleString()} đ`
              : rule.triggerMetric === "ROAS"
              ? `${rule.value}x`
              : rule.value.toLocaleString();

          return (
            <div
              key={rule.id}
              className="bg-[#131a26] p-5 rounded-2xl border border-slate-800 flex flex-col justify-between hover:shadow-md hover:border-slate-700/60 transition-all group"
            >
              <div>
                <div className="flex items-center justify-between gap-3 mb-4">
                  <div className="flex items-center gap-2">
                    <div className="p-2 bg-blue-950/40 rounded-xl border border-blue-900/60 text-blue-400">
                      <Sliders className="w-4 h-4" />
                    </div>
                    <span className="font-bold text-sm text-slate-200">{rule.name}</span>
                  </div>
                  <button
                    onClick={() => handleToggleRule(rule.id, rule.status)}
                    disabled={isViewer}
                    className={cn(
                      "px-2.5 py-0.5 rounded-full text-[10px] font-bold border transition-all cursor-pointer disabled:cursor-default",
                      rule.status
                        ? "bg-emerald-950/60 text-emerald-400 border-emerald-900"
                        : "bg-slate-800 text-slate-500 border-slate-700"
                    )}
                  >
                    {rule.status ? "Kích hoạt" : "Đã tắt"}
                  </button>
                </div>

                {/* If / Then Logic display */}
                <div className="bg-[#0b0f19] p-3.5 rounded-xl border border-slate-800/80 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-bold text-blue-400 uppercase tracking-widest shrink-0">IF:</span>
                    <span className="text-slate-300">
                      {METRIC_LABELS[rule.triggerMetric]}{" "}
                      <strong className="text-white font-black">{rule.operator === "GREATER_THAN" ? ">" : rule.operator === "LESS_THAN" ? "<" : "="}</strong>{" "}
                      {formattedThreshold}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs border-t border-slate-800/60 pt-2">
                    <span className="font-bold text-emerald-400 uppercase tracking-widest shrink-0">THEN:</span>
                    <span className="text-slate-300 font-semibold">{actionText}</span>
                  </div>
                </div>
              </div>

              {/* Footer info: linked campaigns */}
              <div className="flex items-center justify-between border-t border-slate-800/60 mt-4 pt-3 text-[10px] text-slate-500">
                <span>
                  Áp dụng cho:{" "}
                  <strong className="text-slate-400">
                    {rule.campaignRules.length > 0
                      ? rule.campaignRules.map((cr) => cr.campaign.name.replace("CBO - ", "")).join(", ")
                      : "Chưa áp dụng"}
                  </strong>
                </span>
                {!isViewer && (
                  <button
                    onClick={() => handleDeleteRule(rule.id)}
                    className="opacity-0 group-hover:opacity-100 p-1 text-slate-500 hover:text-red-500 rounded transition-all"
                    title="Xóa quy tắc"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Create Rule Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-[#131a26] border border-slate-800 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden animate-in fade-in duration-200">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
              <h2 className="font-bold text-white text-sm flex items-center gap-2">
                <Sliders className="w-4 h-4 text-blue-500" />
                Tạo quy tắc tự động mới
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleCreateRule} className="px-6 py-4 space-y-4 text-xs">
              {/* Name */}
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase mb-1.5">Tên quy tắc *</label>
                <input
                  required
                  type="text"
                  placeholder="Ví dụ: Tắt quảng cáo khi CPA cao..."
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#0b0f19] border border-slate-800 rounded-xl text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>

              {/* IF Condition metric & operator */}
              <div>
                <span className="block text-xs font-bold text-slate-400 uppercase mb-2">ĐIỀU KIỆN (IF)</span>
                <div className="grid grid-cols-3 gap-2">
                  {/* Metric */}
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-1">Đo lường</label>
                    <select
                      value={triggerMetric}
                      onChange={(e) => setTriggerMetric(e.target.value)}
                      className="w-full px-2 py-2 bg-[#0b0f19] border border-slate-800 rounded-xl text-slate-300 focus:outline-none cursor-pointer"
                    >
                      {Object.entries(METRIC_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  {/* Operator */}
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-1">Toán tử</label>
                    <select
                      value={operator}
                      onChange={(e) => setOperator(e.target.value)}
                      className="w-full px-2 py-2 bg-[#0b0f19] border border-slate-800 rounded-xl text-slate-300 focus:outline-none cursor-pointer"
                    >
                      {Object.entries(OPERATOR_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  {/* Value */}
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-1">Giá trị ngưỡng *</label>
                    <input
                      required
                      type="number"
                      step="any"
                      placeholder="e.g. 50000"
                      value={value}
                      onChange={(e) => setValue(e.target.value)}
                      className="w-full px-2 py-2 bg-[#0b0f19] border border-slate-800 rounded-xl text-slate-200 focus:outline-none text-right font-bold"
                    />
                  </div>
                </div>
              </div>

              {/* THEN Action */}
              <div>
                <span className="block text-xs font-bold text-slate-400 uppercase mb-2">HÀNH ĐỘNG THỰC THI (THEN)</span>
                <div className="grid grid-cols-2 gap-3">
                  {/* Action */}
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-1">Hành động</label>
                    <select
                      value={action}
                      onChange={(e) => setAction(e.target.value)}
                      className="w-full px-2.5 py-2 bg-[#0b0f19] border border-slate-800 rounded-xl text-slate-300 focus:outline-none cursor-pointer"
                    >
                      {Object.entries(ACTION_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  {/* Action Value (if budget increase/decrease) */}
                  {(action === "INCREASE_BUDGET" || action === "DECREASE_BUDGET") && (
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-1">Tỷ lệ thay đổi (%) *</label>
                      <div className="relative">
                        <input
                          required
                          type="number"
                          placeholder="e.g. 15"
                          value={actionValue}
                          onChange={(e) => setActionValue(e.target.value)}
                          className="w-full pl-3 pr-8 py-2 bg-[#0b0f19] border border-slate-800 rounded-xl text-slate-200 focus:outline-none font-bold text-right"
                        />
                        <Percent className="w-3.5 h-3.5 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Actions */}
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800 mt-6">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-slate-400 hover:bg-slate-800 rounded-xl transition-colors font-semibold"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex items-center gap-1.5 px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold shadow-md shadow-blue-600/10 disabled:opacity-50"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowRight className="w-3.5 h-3.5" />}
                  Tạo quy tắc
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
