"use client";

import { useState, useEffect } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { BarChart3, FileSpreadsheet, Building2 } from "lucide-react";
import ReportsClient from "@/components/reports/reports-client";
import HourlyReportsTab from "@/components/reports/hourly-reports-tab";
import BranchReportsTab from "@/components/reports/branch-reports-tab";
import { cn } from "@/lib/utils";

type ReportTab = "campaigns" | "hourly" | "branch";

export default function ReportsHub() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const resolveTab = (param: string | null): ReportTab => {
    if (param === "hourly") return "hourly";
    if (param === "branch") return "branch";
    return "campaigns";
  };

  const [activeTab, setActiveTab] = useState<ReportTab>(() =>
    resolveTab(searchParams.get("tab"))
  );

  useEffect(() => {
    const param = searchParams.get("tab");
    if (param === "hourly" || param === "branch" || param === "campaigns") {
      setActiveTab(param);
    }
  }, [searchParams]);

  function handleSwitchTab(tab: ReportTab) {
    setActiveTab(tab);
    const url = tab === "campaigns" ? "/reports" : `/reports?tab=${tab}`;
    router.replace(url, { scroll: false });
  }

  return (
    <div className="space-y-6">
      {/* Thanh chuyển 3 Tab: Chi tiết chiến dịch | Báo cáo khung giờ | Báo cáo theo Cơ sở */}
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
          Báo cáo khung giờ (17h / 24h) &amp; Google Sheet
        </button>

        <button
          type="button"
          onClick={() => handleSwitchTab("branch")}
          className={cn(
            "inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition",
            activeTab === "branch"
              ? "bg-orange-600 text-white shadow-lg shadow-orange-900/40"
              : "border border-slate-800 bg-slate-900/70 text-slate-300 hover:bg-slate-800 hover:text-white"
          )}
        >
          <Building2 className="h-4 w-4" />
          Báo cáo theo Cơ sở (HN / HCM)
        </button>
      </div>

      {activeTab === "campaigns" && <ReportsClient />}
      {activeTab === "hourly" && <HourlyReportsTab />}
      {activeTab === "branch" && <BranchReportsTab />}
    </div>
  );
}
