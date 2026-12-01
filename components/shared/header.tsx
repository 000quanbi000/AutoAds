"use client";

import { signOut } from "next-auth/react";
import Image from "next/image";
import Link from "next/link";
import { useState, useEffect, useCallback } from "react";
import { LogOut, User, ChevronDown, Menu, Globe, Bell, CheckCircle, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/providers/language-provider";
import type { Role } from "@prisma/client";

interface AlertItem {
  id: string;
  type: string;
  title: string;
  message: string;
  createdAt: string;
}

interface HeaderProps {
  user: {
    name?: string | null;
    email?: string | null;
    image?: string | null;
  };
  userRole?: Role;
  title?: string;
  onMenuToggle?: () => void;
}

export function Header({ user, userRole = "VIEWER", title = "Dashboard", onMenuToggle }: HeaderProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const { t, locale, setLocale } = useLanguage();

  const canEditAlerts = userRole === "ADMIN" || userRole === "USER";

  const fetchRecentAlerts = useCallback(async () => {
    try {
      const res = await fetch("/api/alerts?limit=8");
      if (res.ok) {
        const data = await res.json();
        setAlerts(Array.isArray(data) ? data : []);
      }
    } catch {
      // Ignore transient network errors in header polling
    }
  }, []);

  useEffect(() => {
    fetchRecentAlerts();
  }, [fetchRecentAlerts]);

  function handleToggleBell() {
    const next = !bellOpen;
    setBellOpen(next);
    setDropdownOpen(false);
    if (next) {
      fetchRecentAlerts();
    }
  }

  async function handleDismissAlert(id: string) {
    if (!canEditAlerts) return;
    setAlerts((prev) => prev.filter((a) => a.id !== id));
    try {
      await fetch(`/api/alerts?id=${id}`, { method: "DELETE" });
    } catch {
      fetchRecentAlerts();
    }
  }

  async function handleClearAllAlerts() {
    if (!canEditAlerts || alerts.length === 0) return;
    setAlerts([]);
    try {
      await fetch("/api/alerts?all=true", { method: "DELETE" });
    } catch {
      fetchRecentAlerts();
    }
  }

  const urgentCount = alerts.filter((a) => a.type === "DANGER" || a.type === "WARNING").length;
  const badgeCount = urgentCount > 0 ? urgentCount : alerts.length;

  return (
    <header className="sticky top-0 z-40 flex items-center justify-between h-16 px-4 sm:px-6 bg-[#131a26]/85 backdrop-blur-md border-b border-slate-800 text-slate-100 print:hidden">
      {/* Left side: hamburger (mobile) + page title */}
      <div className="flex items-center gap-3">
        <button
          id="mobile-menu-btn"
          onClick={onMenuToggle}
          className="lg:hidden p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors"
          aria-label={t("header.openMenu")}
        >
          <Menu className="w-5 h-5" />
        </button>

        <h2 className="text-base sm:text-lg font-bold text-white truncate max-w-[160px] sm:max-w-none">
          {title}
        </h2>
      </div>

      {/* Right side */}
      <div className="flex items-center gap-2 sm:gap-4">
        {/* Green status badge */}
        <div className="hidden md:flex items-center gap-1.5 px-3 py-1 bg-emerald-950/40 border border-emerald-900 text-emerald-400 text-xs font-semibold rounded-full select-none">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          Hệ thống đang chạy
        </div>

        {/* Language switch */}
        <button
          onClick={() => setLocale(locale === "vi" ? "en" : "vi")}
          className="flex items-center gap-1.5 p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors"
          title={t("header.language")}
        >
          <Globe className="w-4.5 h-4.5" />
          <span className="text-xs font-semibold uppercase">{locale}</span>
        </button>

        {/* Notification bell & dropdown */}
        <div className="relative">
          <button
            onClick={handleToggleBell}
            className="relative p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors"
            aria-label="Thông báo cảnh báo"
          >
            <Bell className="w-4.5 h-4.5" />
            {badgeCount > 0 && (
              <span
                className={cn(
                  "absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-bold flex items-center justify-center text-white",
                  urgentCount > 0 ? "bg-rose-500" : "bg-blue-500"
                )}
              >
                {badgeCount > 9 ? "9+" : badgeCount}
              </span>
            )}
          </button>

          {bellOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setBellOpen(false)} />
              <div className="absolute right-0 mt-2 w-80 sm:w-96 z-20 bg-[#131a26] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
                  <div>
                    <p className="text-xs font-bold text-white">Trung tâm cảnh báo</p>
                    <p className="text-[10px] text-slate-400">
                      {alerts.length > 0
                        ? `${alerts.length} thông báo gần nhất`
                        : "Hệ thống đang ổn định"}
                    </p>
                  </div>
                  {canEditAlerts && alerts.length > 0 && (
                    <button
                      onClick={handleClearAllAlerts}
                      className="flex items-center gap-1 text-[10px] text-rose-400 hover:underline font-semibold"
                    >
                      <Trash2 className="w-3 h-3" />
                      Xóa hết
                    </button>
                  )}
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-slate-800/70">
                  {alerts.length === 0 ? (
                    <div className="py-8 text-center text-slate-400">
                      <CheckCircle className="w-8 h-8 text-emerald-500/70 mx-auto mb-2" />
                      <p className="text-xs">Không có cảnh báo nào mới</p>
                    </div>
                  ) : (
                    alerts.map((a) => {
                      const dotClass =
                        a.type === "DANGER"
                          ? "bg-rose-500"
                          : a.type === "WARNING"
                          ? "bg-amber-500"
                          : a.type === "SUCCESS"
                          ? "bg-emerald-500"
                          : "bg-blue-500";
                      const ageMin = Math.max(
                        1,
                        Math.round((Date.now() - new Date(a.createdAt).getTime()) / 60000)
                      );
                      const timeText =
                        ageMin < 60 ? `${ageMin}p trước` : `${Math.floor(ageMin / 60)}h trước`;

                      return (
                        <div
                          key={a.id}
                          className="px-4 py-3 hover:bg-slate-800/30 flex items-start gap-2.5 text-xs"
                        >
                          <span className={cn("w-2 h-2 rounded-full mt-1.5 shrink-0", dotClass)} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className="font-semibold text-slate-200 truncate">{a.title}</p>
                              <span className="text-[10px] text-slate-500 shrink-0">{timeText}</span>
                            </div>
                            <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-2 leading-relaxed">
                              {a.message}
                            </p>
                          </div>
                          {canEditAlerts && (
                            <button
                              onClick={() => handleDismissAlert(a.id)}
                              className="p-1 text-slate-500 hover:text-slate-300 rounded"
                              title="Ẩn thông báo này"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="px-4 py-2.5 border-t border-slate-800 bg-slate-900/40 text-center">
                  <Link
                    href="/alerts"
                    onClick={() => setBellOpen(false)}
                    className="text-xs font-semibold text-blue-400 hover:text-blue-300"
                  >
                    Xem toàn bộ lịch sử cảnh báo →
                  </Link>
                </div>
              </div>
            </>
          )}
        </div>

        {/* User menu */}
        <div className="relative">
          <button
            id="user-menu-btn"
            onClick={() => {
              setDropdownOpen(!dropdownOpen);
              setBellOpen(false);
            }}
            className="flex items-center gap-2 sm:gap-2.5 px-2 sm:px-3 py-1.5 rounded-xl hover:bg-slate-800/80 transition-colors"
          >
            <div className="relative w-8 h-8 rounded-full overflow-hidden bg-gradient-to-br from-blue-500 to-indigo-600 flex-shrink-0">
              {user.image ? (
                <Image
                  src={user.image}
                  alt={user.name ?? t("header.defaultUser")}
                  fill
                  className="object-cover"
                />
              ) : (
                <User className="w-4 h-4 text-white absolute inset-0 m-auto" />
              )}
            </div>
            <div className="hidden sm:block text-left">
              <p className="text-xs font-semibold text-slate-200 leading-tight">
                {user.name ?? t("header.defaultUser")}
              </p>
              <p className="text-[10px] text-slate-500 leading-tight">{user.email}</p>
            </div>
            <ChevronDown
              className={cn(
                "w-3.5 h-3.5 text-slate-500 transition-transform",
                dropdownOpen && "rotate-180"
              )}
            />
          </button>

          {/* Dropdown */}
          {dropdownOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setDropdownOpen(false)} />
              <div className="absolute right-0 mt-2 w-56 z-20 bg-[#131a26] border border-slate-800 rounded-xl shadow-2xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-800">
                  <p className="text-sm font-semibold text-slate-200 truncate">{user.name}</p>
                  <p className="text-xs text-slate-500 truncate">{user.email}</p>
                </div>
                <button
                  id="logout-btn"
                  onClick={() => signOut({ callbackUrl: "/login" })}
                  className="flex items-center gap-2 w-full px-4 py-2.5 text-sm text-rose-500 hover:bg-rose-950/20 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  {t("header.logout")}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
