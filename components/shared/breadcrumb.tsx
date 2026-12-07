"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Home } from "lucide-react";
import { cn } from "@/lib/utils";

/* ── Route label map ── */
const ROUTE_LABELS: Record<string, string> = {
  dashboard: "Tổng quan",
  campaigns: "Chiến dịch",
  launcher: "Lên Camp nhanh",
  rules: "Quy tắc tự động",
  schedules: "Lịch trình",
  budgets: "Ngân sách",
  reports: "Báo cáo",
  "sheet-reports": "Báo cáo Google Sheet",
  alerts: "Cảnh báo",
  logs: "Nhật ký hệ thống",
  users: "Người dùng",
  audit: "Nhật ký quản trị",
  settings: "Cài đặt",
};

interface Crumb {
  label: string;
  href: string;
  current: boolean;
}

function buildCrumbs(pathname: string): Crumb[] {
  const segments = pathname.split("/").filter(Boolean);
  const crumbs: Crumb[] = [];

  crumbs.push({ label: "Trang chủ", href: "/dashboard", current: false });

  let accumulated = "";
  segments.forEach((seg, i) => {
    accumulated += `/${seg}`;
    const isCurrent = i === segments.length - 1;
    const label = ROUTE_LABELS[seg] ?? seg.charAt(0).toUpperCase() + seg.slice(1);

    if (seg === "dashboard" && segments.length === 1) {
      crumbs[0].current = true;
      return;
    }
    if (seg === "dashboard") return;

    crumbs.push({ label, href: accumulated, current: isCurrent });
  });

  return crumbs;
}

export function Breadcrumb({ className }: { className?: string }) {
  const pathname = usePathname();
  const crumbs = buildCrumbs(pathname);

  if (crumbs.length <= 1) return null;

  return (
    <nav
      aria-label="Breadcrumb"
      className={cn(
        "flex items-center gap-1.5 text-xs text-slate-400 mb-4 print:hidden",
        className
      )}
    >
      {crumbs.map((crumb, i) => (
        <span key={crumb.href} className="flex items-center gap-1.5">
          {i === 0 && <Home className="w-3 h-3 flex-shrink-0 text-slate-500" />}
          {crumb.current ? (
            <span className="font-semibold text-slate-200">{crumb.label}</span>
          ) : (
            <Link
              href={crumb.href}
              className="hover:text-blue-400 transition-colors"
            >
              {crumb.label}
            </Link>
          )}
          {!crumb.current && (
            <ChevronRight className="w-3 h-3 flex-shrink-0 text-slate-600" />
          )}
        </span>
      ))}
    </nav>
  );
}
