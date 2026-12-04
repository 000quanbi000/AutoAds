"use client";

import { useState, useEffect } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { BarChart3, FileSpreadsheet } from "lucide-react";
import ReportsClient from "@/components/reports/reports-client";
import HourlyReportsTab from "@/components/reports/hourly-reports-tab";
import { cn } from "@/lib/utils";

export default function ReportsHub() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialTab = searchParams.get("tab") === "hourly" ? "hourly" : "campaigns";
  const [activeTab, setActiveTab] = useState<"campaigns" | "hourly">(initialTab);

  useEffect(() => {
    const param = searchParams.get("tab");
    if (param === "hourly") setActiveTab("hourly");
    else if (param === "campaigns") setActiveTab("campaigns");
  }, [searchParams]);

  function handleSwitchTab(tab: "campaigns" | "hourly") {
    setActiveTab(tab);
    router.replace(tab === "hourly" ? "/reports?tab=hourly" : "/reports", { scroll: false });
  }

  return (
    <div className="space-y-6">
      {/* Thanh chuyển Tab gộp chung Báo cáo chiến dịch & Báo cáo khung giờ / Google Sheet */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
        <button
          type="button"
          onClick={() => handleSwitchTab("campaigns")}
          className={cn(
            "inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition",
            activeTab === "campaigns"
              ? "bg-blue-600 text-white shadow-lg shadow-blue-900/40"
              : "border border-slate-800 bg-slate-900/70 text-slate-300 hover:bg-slate-800 hover:text-white"
          )}
        >
          <BarChart3 className="h-4 w-4" />
          Chi tiết chiến dịch
        </button>

        <button
          type="button"
          onClick={() => handleSwitchTab("hourly")}
          className={cn(
            "inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition",
            activeTab === "hourly"
              ? "bg-emerald-600 text-white shadow-lg shadow-emerald-900/40"
              : "border border-slate-800 bg-slate-900/70 text-slate-300 hover:bg-slate-800 hover:text-white"
          )}
        >
          <FileSpreadsheet className="h-4 w-4" />
          Báo cáo khung giờ (17h / 24h) & Google Sheet
        </button>
      </div>

      {activeTab === "campaigns" ? <ReportsClient /> : <HourlyReportsTab />}
    </div>
  );
}
