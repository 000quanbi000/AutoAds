"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Sidebar } from "@/components/shared/sidebar";
import { Header } from "@/components/shared/header";
import { Breadcrumb } from "@/components/shared/breadcrumb";
import type { Role } from "@prisma/client";

const PAGE_TITLES: Record<string, string> = {
  "/dashboard": "Tổng quan",
  "/campaigns": "Chiến dịch",
  "/rules": "Quy tắc tự động",
  "/schedules": "Lịch trình",
  "/budgets": "Ngân sách",
  "/reports": "Báo cáo",
  "/alerts": "Cảnh báo",
  "/logs": "Nhật ký hệ thống",
  "/users": "Quản lý người dùng",
  "/audit": "Nhật ký quản trị",
  "/settings": "Cài đặt",
};

interface DashboardShellProps {
  children: React.ReactNode;
  userRole: Role;
  user: {
    name?: string | null;
    email?: string | null;
    image?: string | null;
  };
}

export function DashboardShell({ children, userRole, user }: DashboardShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const pathname = usePathname();

  // Find matching title: exact match first, then prefix match
  const title =
    PAGE_TITLES[pathname] ??
    Object.entries(PAGE_TITLES).find(([key]) => pathname.startsWith(key + "/"))?.[1] ??
    "Marketing Admin";

  return (
    <div className="flex h-screen bg-[#0b0f19] dark text-slate-100">
      <Sidebar
        userRole={userRole}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      {/* Main content — on desktop offset by sidebar width */}
      <div className="flex flex-col flex-1 lg:ml-64 overflow-hidden min-w-0">
        <Header
          user={user}
          userRole={userRole}
          title={title}
          onMenuToggle={() => setSidebarOpen((prev) => !prev)}
        />
        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <Breadcrumb />
          {children}
        </main>
      </div>
    </div>
  );
}
