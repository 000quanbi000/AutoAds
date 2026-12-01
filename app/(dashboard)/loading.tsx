import { Loader2 } from "lucide-react";

export default function DashboardLoading() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[400px] w-full gap-3 py-20">
      <div className="relative flex items-center justify-center">
        {/* Outer spinner */}
        <div className="w-12 h-12 rounded-full border-2 border-blue-100 border-t-blue-600 animate-spin" />
        {/* Inner static icon with pulsing */}
        <div className="absolute">
          <Loader2 className="w-5 h-5 text-blue-600 animate-pulse" />
        </div>
      </div>
      <p className="text-xs font-medium text-slate-400 mt-2 tracking-wider uppercase">
        Đang tải dữ liệu...
      </p>
    </div>
  );
}
