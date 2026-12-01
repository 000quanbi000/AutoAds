"use client";

import { useState, useEffect } from "react";
import { Clock, Plus, Trash2, Loader2, CheckCircle, ToggleLeft, ToggleRight, Play } from "lucide-react";
import { cn } from "@/lib/utils";

interface Schedule {
  id: string;
  time: string;
  name: string;
  description: string | null;
  action: string;
  enabled: boolean;
}

const ACTION_LABELS: Record<string, string> = {
  TURN_ON_ALL: "Bật tất cả chiến dịch",
  INCREASE_15: "Tăng 15% ngân sách",
  STOP_80: "Dừng khi vượt 80% ngân sách",
  TURN_OFF_INEFFICIENT: "Tắt chiến dịch kém hiệu quả",
  CUSTOM_ACTION: "Tác vụ tùy chỉnh",
};

export default function SchedulesClient() {
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  
  // Form fields
  const [name, setName] = useState("");
  const [time, setTime] = useState("08:00");
  const [description, setDescription] = useState("");
  const [action, setAction] = useState("TURN_ON_ALL");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    fetchSchedules();
  }, []);

  async function fetchSchedules() {
    setLoading(true);
    try {
      const res = await fetch("/api/schedules");
      if (res.ok) {
        const data = await res.json();
        setSchedules(data);
      }
    } catch (err) {
      console.error("Failed to fetch schedules:", err);
    } finally {
      setLoading(false);
    }
  }

  async function handleToggle(id: string, currentStatus: boolean) {
    // Optimistic update
    setSchedules((prev) =>
      prev.map((s) => (s.id === id ? { ...s, enabled: !currentStatus } : s))
    );

    try {
      const res = await fetch("/api/schedules", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, enabled: !currentStatus }),
      });
      if (!res.ok) {
        // Rollback on error
        setSchedules((prev) =>
          prev.map((s) => (s.id === id ? { ...s, enabled: currentStatus } : s))
        );
      }
    } catch (err) {
      console.error("Failed to toggle schedule:", err);
      // Rollback on error
      setSchedules((prev) =>
        prev.map((s) => (s.id === id ? { ...s, enabled: currentStatus } : s))
      );
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Bạn có chắc chắn muốn xóa lịch trình này?")) return;

    try {
      const res = await fetch(`/api/schedules?id=${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setSchedules((prev) => prev.filter((s) => s.id !== id));
      }
    } catch (err) {
      console.error("Failed to delete schedule:", err);
    }
  }

  async function handleRunNow(id: string, schedName: string) {
    setRunningId(id);
    setMessage(null);
    try {
      const res = await fetch("/api/schedules/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (res.ok) {
        setMessage(
          `Đã thực thi "${schedName}" thành công (tác động ${data.affectedCount ?? 0} chiến dịch)!`
        );
        setTimeout(() => setMessage(null), 4000);
      } else {
        setMessage(data.error || "Không thể chạy lịch trình.");
      }
    } catch {
      setMessage("Lỗi kết nối khi chạy lịch trình.");
    } finally {
      setRunningId(null);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name || !time) return;

    setSubmitting(true);
    setMessage(null);
    try {
      const res = await fetch("/api/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, time, description, action }),
      });

      if (res.ok) {
        const newSched = await res.json();
        setSchedules((prev) => [...prev, newSched].sort((a, b) => a.time.localeCompare(b.time)));
        setName("");
        setDescription("");
        setTime("08:00");
        setAction("TURN_ON_ALL");
        setShowAddForm(false);
        setMessage("Tạo lịch trình thành công!");
        setTimeout(() => setMessage(null), 3000);
      } else {
        setMessage("Lỗi khi tạo lịch trình.");
      }
    } catch (err) {
      setMessage("Có lỗi xảy ra.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6 text-slate-100 max-w-5xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-blue-500/10 border border-blue-500/20 rounded-xl text-blue-400">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold">Lập lịch tự động</h1>
            <p className="text-xs text-slate-400">Thiết lập khung giờ chạy tự động cho hệ thống AutoAds</p>
          </div>
        </div>

        <button
          onClick={() => setShowAddForm(!showAddForm)}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-medium transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Thêm lịch trình
        </button>
      </div>

      {message && (
        <div className="p-3 bg-blue-950/30 border border-blue-900/50 rounded-xl text-xs text-blue-400 flex items-center gap-2">
          <CheckCircle className="w-4 h-4" />
          <span>{message}</span>
        </div>
      )}

      {/* Add Form Card */}
      {showAddForm && (
        <div className="bg-[#1e293b]/50 backdrop-blur-md rounded-2xl border border-slate-800 p-6 max-w-xl animate-in fade-in slide-in-from-top-4 duration-200">
          <h2 className="font-semibold text-sm mb-4">Lên lịch tác vụ mới</h2>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[11px] text-slate-400 font-medium">Khung giờ chạy (HH:MM)</label>
                <input
                  type="time"
                  required
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="w-full bg-[#0f172a]/60 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500/50"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] text-slate-400 font-medium">Hành động kích hoạt</label>
                <select
                  value={action}
                  onChange={(e) => setAction(e.target.value)}
                  className="w-full bg-[#0f172a]/60 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500/50"
                >
                  <option value="TURN_ON_ALL">Bật tất cả chiến dịch</option>
                  <option value="INCREASE_15">Tăng 15% ngân sách</option>
                  <option value="STOP_80">Dừng khi vượt 80% ngân sách</option>
                  <option value="TURN_OFF_INEFFICIENT">Tắt chiến dịch kém hiệu quả</option>
                  <option value="CUSTOM_ACTION">Tác vụ tùy chỉnh</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] text-slate-400 font-medium">Tên lịch trình</label>
              <input
                type="text"
                required
                placeholder="Ví dụ: Reset ngân sách ngày"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-[#0f172a]/60 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-blue-500/50"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] text-slate-400 font-medium">Mô tả chi tiết</label>
              <textarea
                placeholder="Ví dụ: Tự động chạy và đặt lại chi tiêu chiến dịch lúc 00:00"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full bg-[#0f172a]/60 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-blue-500/50 h-20 resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-4 py-2 border border-slate-800 hover:bg-slate-800/40 text-slate-300 rounded-xl text-sm font-medium transition-colors cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-xl text-sm font-medium transition-colors cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                Lưu lịch trình
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Schedules List */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
          <p className="text-xs text-slate-400">Đang tải lịch trình chạy...</p>
        </div>
      ) : schedules.length === 0 ? (
        <div className="bg-[#1e293b]/30 border border-slate-800/80 rounded-2xl p-8 text-center">
          <Clock className="w-8 h-8 text-slate-500 mx-auto mb-3" />
          <p className="text-sm text-slate-300 font-medium">Chưa có lịch trình nào</p>
          <p className="text-xs text-slate-500 mt-1">Hãy nhấp vào "Thêm lịch trình" để thiết lập tiến trình tự động đầu tiên.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {schedules.map((sched) => (
            <div
              key={sched.id}
              className={cn(
                "bg-[#1e293b]/50 border rounded-2xl p-5 flex flex-col justify-between gap-4 transition-all duration-200",
                sched.enabled ? "border-slate-800" : "border-slate-800/50 opacity-60"
              )}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex items-center justify-center w-12 h-12 rounded-xl bg-slate-900/80 border border-slate-800/60 font-bold text-lg text-blue-400">
                    {sched.time}
                  </div>
                  <div>
                    <h3 className="font-semibold text-sm text-slate-200">{sched.name}</h3>
                    <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">{sched.description || "Không có mô tả"}</p>
                  </div>
                </div>

                <button
                  onClick={() => handleToggle(sched.id, sched.enabled)}
                  className="text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                >
                  {sched.enabled ? (
                    <ToggleRight className="w-9 h-9 text-blue-500" />
                  ) : (
                    <ToggleLeft className="w-9 h-9 text-slate-600" />
                  )}
                </button>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-800/60">
                <span className="px-2.5 py-1 rounded-lg bg-blue-950/40 border border-blue-900/30 text-[10px] font-bold text-blue-400 uppercase">
                  {ACTION_LABELS[sched.action] || sched.action}
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => handleRunNow(sched.id, sched.name)}
                    disabled={runningId === sched.id}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-950/40 border border-emerald-900/50 text-emerald-400 hover:bg-emerald-900/40 text-[11px] font-semibold transition-all cursor-pointer disabled:opacity-50"
                    title="Thực thi lịch trình này ngay lập tức"
                  >
                    {runningId === sched.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3 h-3" />
                    )}
                    Chạy ngay
                  </button>

                  <button
                    onClick={() => handleDelete(sched.id)}
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-800 hover:text-rose-400 transition-all cursor-pointer"
                    title="Xóa lịch trình"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
