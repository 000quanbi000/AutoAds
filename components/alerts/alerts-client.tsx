"use client";

import { useState } from "react";
import { AlertCircle, AlertTriangle, CheckCircle, Info, Trash2, X, Filter } from "lucide-react";
import { cn } from "@/lib/utils";

interface SystemAlert {
  id: string;
  type: "DANGER" | "WARNING" | "SUCCESS" | "INFO";
  title: string;
  message: string;
  campaignId: string | null;
  createdAt: string;
}

interface AlertsClientProps {
  initialAlerts: SystemAlert[];
}

export default function AlertsClient({ initialAlerts }: AlertsClientProps) {
  const [alerts, setAlerts] = useState<SystemAlert[]>(initialAlerts);
  const [filterType, setFilterType] = useState<string>("ALL");

  async function handleDismiss(id: string) {
    try {
      const res = await fetch(`/api/alerts?id=${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setAlerts((prev) => prev.filter((a) => a.id !== id));
      }
    } catch (err) {
      console.error("Failed to dismiss alert:", err);
    }
  }

  async function handleClearAll() {
    if (!confirm("Bạn có chắc chắn muốn xóa toàn bộ cảnh báo?")) return;

    try {
      const res = await fetch("/api/alerts?all=true", {
        method: "DELETE",
      });
      if (res.ok) {
        setAlerts([]);
      }
    } catch (err) {
      console.error("Failed to clear alerts:", err);
    }
  }

  const filteredAlerts = alerts.filter(
    (a) => filterType === "ALL" || a.type === filterType
  );

  function getAlertStyles(type: string) {
    switch (type) {
      case "DANGER":
        return {
          icon: AlertCircle,
          colorClass: "text-rose-400 bg-rose-500/10 border-rose-500/20",
          borderClass: "border-rose-950/40",
          indicator: "bg-rose-500",
        };
      case "WARNING":
        return {
          icon: AlertTriangle,
          colorClass: "text-amber-400 bg-amber-500/10 border-amber-500/20",
          borderClass: "border-amber-950/40",
          indicator: "bg-amber-500",
        };
      case "SUCCESS":
        return {
          icon: CheckCircle,
          colorClass: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
          borderClass: "border-emerald-950/40",
          indicator: "bg-emerald-500",
        };
      case "INFO":
      default:
        return {
          icon: Info,
          colorClass: "text-blue-400 bg-blue-500/10 border-blue-500/20",
          borderClass: "border-blue-950/40",
          indicator: "bg-blue-500",
        };
    }
  }

  return (
    <div className="space-y-6 text-slate-100 max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-400">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold">Cảnh báo hệ thống</h1>
            <p className="text-xs text-slate-400">Xem và quản lý các cảnh báo bất thường hoặc sự kiện tự động</p>
          </div>
        </div>

        {alerts.length > 0 && (
          <button
            onClick={handleClearAll}
            className="flex items-center gap-2 px-4 py-2 border border-slate-800 hover:bg-slate-800/80 text-slate-300 hover:text-white rounded-xl text-sm font-medium transition-colors cursor-pointer self-start sm:self-auto"
          >
            <Trash2 className="w-4 h-4 text-rose-400" />
            Xóa tất cả
          </button>
        )}
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800/60 pb-3">
        <span className="text-xs text-slate-500 flex items-center gap-1 mr-2">
          <Filter className="w-3.5 h-3.5" /> Lọc theo:
        </span>
        {[
          { key: "ALL", label: "Tất cả" },
          { key: "DANGER", label: "🔴 Danger" },
          { key: "WARNING", label: "🟡 Warning" },
          { key: "SUCCESS", label: "🟢 Success" },
          { key: "INFO", label: "🔵 Info" },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setFilterType(tab.key)}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer",
              filterType === tab.key
                ? "bg-slate-800 text-white border border-slate-700"
                : "text-slate-400 hover:bg-slate-900/60 hover:text-slate-200"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Alerts List */}
      {filteredAlerts.length === 0 ? (
        <div className="bg-[#1e293b]/30 border border-slate-800/80 rounded-2xl p-10 text-center">
          <CheckCircle className="w-10 h-10 text-emerald-500/70 mx-auto mb-3" />
          <p className="text-sm text-slate-300 font-medium">Hệ thống an toàn</p>
          <p className="text-xs text-slate-500 mt-1">Không có cảnh báo nào cần xử lý lúc này.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredAlerts.map((alert) => {
            const styles = getAlertStyles(alert.type);
            const Icon = styles.icon;

            return (
              <div
                key={alert.id}
                className={cn(
                  "bg-[#1e293b]/40 border rounded-2xl p-4 flex gap-4 items-start justify-between transition-all duration-200 hover:bg-[#1e293b]/60",
                  styles.borderClass
                )}
              >
                <div className="flex gap-3 items-start">
                  <div className={cn("p-2 rounded-xl border shrink-0", styles.colorClass)}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold text-sm text-slate-200">{alert.title}</h3>
                      <span className="text-[10px] text-slate-500">
                        {new Date(alert.createdAt).toLocaleString("vi-VN", {
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                          day: "2-digit",
                          month: "2-digit",
                        })}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{alert.message}</p>
                  </div>
                </div>

                <button
                  onClick={() => handleDismiss(alert.id)}
                  className="p-1 rounded-lg text-slate-500 hover:bg-slate-800/80 hover:text-slate-300 transition-all cursor-pointer shrink-0"
                  title="Bỏ qua cảnh báo"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
