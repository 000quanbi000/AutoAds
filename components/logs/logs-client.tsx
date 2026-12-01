"use client";

import { useState } from "react";
import {
  History,
  AlertTriangle,
  Clock,
  CheckCircle,
  XCircle,
  Info,
  Search,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Log {
  id: string;
  time: string;
  action: string;
  target: string;
  status: string;
  message: string;
}

interface Alert {
  id: string;
  type: string;
  title: string;
  message: string;
  createdAt: string;
}

interface LogsClientProps {
  initialLogs: Log[];
  initialAlerts: Alert[];
}

export default function LogsClient({ initialLogs, initialAlerts }: LogsClientProps) {
  const [activeTab, setActiveTab] = useState<"logs" | "alerts">("logs");
  const [search, setSearch] = useState("");

  const filteredLogs = initialLogs.filter((l) => {
    const matchesSearch =
      l.action.toLowerCase().includes(search.toLowerCase()) ||
      l.target.toLowerCase().includes(search.toLowerCase()) ||
      l.message.toLowerCase().includes(search.toLowerCase());
    return matchesSearch;
  });

  const filteredAlerts = initialAlerts.filter((a) => {
    const matchesSearch =
      a.title.toLowerCase().includes(search.toLowerCase()) ||
      a.message.toLowerCase().includes(search.toLowerCase());
    return matchesSearch;
  });

  return (
    <div className="space-y-6">
      {/* Tab Switcher & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[#131a26] p-4 rounded-2xl border border-slate-800">
        {/* Tabs */}
        <div className="flex items-center gap-1.5 bg-[#0b0f19] p-1 rounded-xl border border-slate-800/80">
          <button
            onClick={() => {
              setActiveTab("logs");
              setSearch("");
            }}
            className={cn(
              "flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-all",
              activeTab === "logs"
                ? "bg-blue-600 text-white shadow-md shadow-blue-600/10"
                : "text-slate-400 hover:text-white"
            )}
          >
            <History className="w-4 h-4" />
            Nhật ký hệ thống ({initialLogs.length})
          </button>
          <button
            onClick={() => {
              setActiveTab("alerts");
              setSearch("");
            }}
            className={cn(
              "flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-all",
              activeTab === "alerts"
                ? "bg-blue-600 text-white shadow-md shadow-blue-600/10"
                : "text-slate-400 hover:text-white"
            )}
          >
            <AlertTriangle className="w-4 h-4" />
            Cảnh báo khẩn cấp ({initialAlerts.length})
          </button>
        </div>

        {/* Search Input */}
        <div className="relative w-full md:max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input
            type="text"
            placeholder={activeTab === "logs" ? "Tìm kiếm nhật ký..." : "Tìm kiếm cảnh báo..."}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-[#0b0f19] border border-slate-800 rounded-xl text-slate-200 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* Main Lists Card */}
      <div className="bg-[#131a26] border border-slate-800 rounded-2xl overflow-hidden shadow-sm">
        {activeTab === "logs" ? (
          /* Logs Tab */
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-800 text-slate-500 font-semibold uppercase tracking-wider text-[10px] bg-slate-900/30">
                  <th className="px-5 py-4">Thời gian</th>
                  <th className="px-4 py-4">Hành động</th>
                  <th className="px-4 py-4">Đối tượng</th>
                  <th className="px-5 py-4">Chi tiết hoạt động</th>
                  <th className="px-5 py-4 text-center">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-medium">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-8 text-slate-500">
                      Không tìm thấy bản ghi nhật ký nào.
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-800/10 transition-colors">
                      <td className="px-5 py-4 text-slate-400 tabular-nums">
                        {new Date(l.time).toLocaleString("vi-VN", {
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })}
                      </td>
                      <td className="px-4 py-4 text-slate-200 font-bold">{l.action}</td>
                      <td className="px-4 py-4">
                        <span className="bg-slate-800/80 px-2 py-0.5 rounded text-slate-300">
                          {l.target}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-slate-300 leading-relaxed max-w-sm truncate" title={l.message}>
                        {l.message}
                      </td>
                      <td className="px-5 py-4 text-center">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border",
                            l.status === "SUCCESS"
                              ? "bg-emerald-950/60 text-emerald-400 border-emerald-900"
                              : "bg-rose-950/60 text-rose-400 border-rose-900"
                          )}
                        >
                          {l.status === "SUCCESS" ? (
                            <>
                              <CheckCircle className="w-3 h-3" /> Thành công
                            </>
                          ) : (
                            <>
                              <XCircle className="w-3 h-3" /> Lỗi
                            </>
                          )}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          /* Alerts Tab */
          <div className="p-5 space-y-3">
            {filteredAlerts.length === 0 ? (
              <p className="text-center py-8 text-slate-500">Không tìm thấy cảnh báo nào.</p>
            ) : (
              filteredAlerts.map((a) => {
                const ageMin = Math.max(
                  1,
                  Math.round((Date.now() - new Date(a.createdAt).getTime()) / 60000)
                );
                const relativeTime = ageMin < 60 ? `${ageMin} phút trước` : `${Math.floor(ageMin / 60)} giờ trước`;

                const typeStyles =
                  a.type === "DANGER"
                    ? "bg-rose-950/20 border-rose-950/60 text-rose-300"
                    : a.type === "WARNING"
                    ? "bg-amber-950/20 border-amber-950/60 text-amber-300"
                    : "bg-blue-950/20 border-blue-950/60 text-blue-300";

                const dotColor =
                  a.type === "DANGER"
                    ? "bg-rose-500"
                    : a.type === "WARNING"
                    ? "bg-amber-500"
                    : "bg-blue-500";

                return (
                  <div
                    key={a.id}
                    className={cn(
                      "flex items-start gap-3 p-4 rounded-xl border text-xs",
                      typeStyles
                    )}
                  >
                    <span className={cn("w-2 h-2 rounded-full mt-1.5 shrink-0 animate-pulse", dotColor)} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-4">
                        <h3 className="font-black text-slate-200 text-sm">{a.title}</h3>
                        <span className="text-[10px] text-slate-500 font-semibold tabular-nums flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {relativeTime} ({new Date(a.createdAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })})
                        </span>
                      </div>
                      <p className="mt-1 leading-relaxed text-slate-300 text-xs">{a.message}</p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
}
