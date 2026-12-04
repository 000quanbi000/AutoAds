"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/providers/language-provider";
import {
  LayoutDashboard,
  TrendingUp,
  Sliders,
  Clock,
  DollarSign,
  BarChart3,
  FileSpreadsheet,
  AlertCircle,
  History,
  Settings,
  Users,
  ShieldCheck,
  X,
  Plus,
  Tv,
  KeyRound,
  RefreshCw,
  Trash2,
  Loader2,
  Edit2,
} from "lucide-react";
import type { Role } from "@prisma/client";

interface NavItem {
  labelKey: string;
  href: string;
  icon: React.ElementType;
  roles?: Role[];
}

const navItems: NavItem[] = [
  { labelKey: "sidebar.dashboard", href: "/dashboard", icon: LayoutDashboard },
  { labelKey: "sidebar.campaigns", href: "/campaigns", icon: TrendingUp },
  { labelKey: "sidebar.rules", href: "/rules", icon: Sliders },
  { labelKey: "sidebar.schedules", href: "/schedules", icon: Clock },
  { labelKey: "sidebar.budgets", href: "/budgets", icon: DollarSign },
  { labelKey: "sidebar.reports", href: "/reports", icon: BarChart3 },
  { labelKey: "sidebar.sheetReports", href: "/sheet-reports", icon: FileSpreadsheet, roles: ["ADMIN", "USER"] },
  { labelKey: "sidebar.alerts", href: "/alerts", icon: AlertCircle },
  { labelKey: "sidebar.logs", href: "/logs", icon: History },
  { labelKey: "sidebar.users", href: "/users", icon: Users, roles: ["ADMIN"] },
  { labelKey: "sidebar.audit", href: "/audit", icon: ShieldCheck, roles: ["ADMIN"] },
  { labelKey: "sidebar.settings", href: "/settings", icon: Settings, roles: ["ADMIN", "USER"] },
];

interface AdAccount {
  id: string;
  name: string;
  fbAccountId?: string | null;
  status: string;
  balance: number;
  currency: string;
  hasToken?: boolean;
}

interface SidebarProps {
  userRole: Role;
  isOpen: boolean;
  onClose: () => void;
}

export function Sidebar({ userRole, isOpen, onClose }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useLanguage();
  const [adAccounts, setAdAccounts] = useState<AdAccount[]>([]);

  // Modal state for Add/Edit BM Account
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<AdAccount | null>(null);
  const [bmName, setBmName] = useState("");
  const [fbAccountId, setFbAccountId] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [clearToken, setClearToken] = useState(false);
  const [balance, setBalance] = useState("50000000");
  const [currency, setCurrency] = useState("VND");
  const [bmStatus, setBmStatus] = useState("ACTIVE");
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalSuccess, setModalSuccess] = useState<string | null>(null);

  const canEditAccounts = userRole === "ADMIN" || userRole === "USER";

  useEffect(() => {
    fetchAccounts();
  }, []);

  async function fetchAccounts() {
    try {
      const res = await fetch("/api/ad-accounts");
      if (res.ok) {
        const data = await res.json();
        setAdAccounts(data);
      }
    } catch (err) {
      console.error("Failed to fetch ad accounts:", err);
    }
  }

  function openAddModal() {
    setEditingAccount(null);
    setBmName("");
    setFbAccountId("");
    setAccessToken("");
    setClearToken(false);
    setBalance("50000000");
    setCurrency("VND");
    setBmStatus("ACTIVE");
    setModalError(null);
    setModalSuccess(null);
    setModalOpen(true);
  }

  function openEditModal(acc: AdAccount) {
    if (!canEditAccounts) return;
    setEditingAccount(acc);
    setBmName(acc.name);
    setFbAccountId(acc.fbAccountId || "");
    setAccessToken("");
    setClearToken(false);
    setBalance(String(acc.balance ?? 0));
    setCurrency(acc.currency || "VND");
    setBmStatus(acc.status || "ACTIVE");
    setModalError(null);
    setModalSuccess(null);
    setModalOpen(true);
  }

  async function handleSaveAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!bmName.trim()) {
      setModalError("Vui lòng nhập tên tài khoản BM.");
      return;
    }

    setSaving(true);
    setModalError(null);
    setModalSuccess(null);

    try {
      const url = editingAccount ? `/api/ad-accounts/${editingAccount.id}` : "/api/ad-accounts";
      const method = editingAccount ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: bmName.trim(),
          fbAccountId: fbAccountId.trim() || null,
          balance: parseFloat(balance) || 0,
          currency,
          status: bmStatus,
          ...(accessToken.trim() ? { accessToken: accessToken.trim() } : {}),
          ...(clearToken ? { clearToken: true } : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || "Lưu tài khoản thất bại.");
        return;
      }

      await fetchAccounts();
      setModalOpen(false);
      router.refresh();
    } catch (err) {
      console.error("Failed to save ad account:", err);
      setModalError("Lỗi kết nối máy chủ.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSyncFacebook() {
    if (!editingAccount) return;
    setSyncing(true);
    setModalError(null);
    setModalSuccess(null);

    try {
      const res = await fetch(`/api/ad-accounts/${editingAccount.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ syncNow: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || "Đồng bộ Facebook thất bại.");
      } else {
        setModalSuccess("Đồng bộ chiến dịch từ Facebook thành công!");
        router.refresh();
      }
    } catch {
      setModalError("Lỗi kết nối khi đồng bộ Facebook.");
    } finally {
      setSyncing(false);
    }
  }

  async function handleDeleteAccount() {
    if (!editingAccount) return;
    if (
      !confirm(
        `Bạn có chắc chắn muốn xóa tài khoản "${editingAccount.name}" cùng toàn bộ chiến dịch trực thuộc?`
      )
    ) {
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/ad-accounts/${editingAccount.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await fetchAccounts();
        setModalOpen(false);
        router.refresh();
      } else {
        const data = await res.json();
        setModalError(data.error || "Không thể xóa tài khoản.");
      }
    } catch {
      setModalError("Lỗi kết nối khi xóa tài khoản.");
    } finally {
      setSaving(false);
    }
  }

  const visibleItems = navItems.filter(
    (item) => !item.roles || item.roles.includes(userRole)
  );

  return (
    <>
      {/* Mobile overlay backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Sidebar panel */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex flex-col w-64 bg-slate-900 border-r border-slate-800 transition-transform duration-300 ease-in-out",
          "lg:translate-x-0",
          isOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        )}
      >
        {/* Logo */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex items-center justify-center w-9 h-9 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-xl shadow-lg shadow-blue-500/30">
              <Tv className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-white leading-tight">Auto Ads Facebook</h1>
              <p className="text-[10px] text-slate-500">Hệ thống tự động quản lý & tối ưu</p>
            </div>
          </div>
          {/* Close button (mobile only) */}
          <button
            onClick={onClose}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label={t("sidebar.closeMenu")}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {visibleItems.map((item) => {
            const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
            const Icon = item.icon;

            return (
              <Link
                key={item.href}
                href={item.href}
                id={`nav-${item.href.replace("/", "")}`}
                onClick={onClose}
                className={cn(
                  "flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold transition-all duration-150 group",
                  isActive
                    ? "bg-blue-600 text-white shadow-lg shadow-blue-600/20"
                    : "text-slate-400 hover:text-white hover:bg-slate-800/60 hover:translate-x-0.5"
                )}
              >
                <Icon
                  className={cn(
                    "w-4 h-4 flex-shrink-0 transition-colors",
                    isActive ? "text-white" : "text-slate-500 group-hover:text-slate-300"
                  )}
                  size={16}
                />
                {t(item.labelKey)}
              </Link>
            );
          })}

          {/* Ad Accounts Section */}
          <div className="pt-6">
            <p className="px-3 text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-2">
              {t("sidebar.adAccounts")}
            </p>
            <div className="space-y-1">
              {adAccounts.map((acc) => (
                <div
                  key={acc.id}
                  onClick={() => openEditModal(acc)}
                  className={cn(
                    "flex items-center justify-between px-3 py-2 rounded-xl text-xs text-slate-400 hover:bg-slate-800/40 group",
                    canEditAccounts && "cursor-pointer"
                  )}
                  title={canEditAccounts ? "Nhấn để cấu hình tài khoản BM / Facebook Token" : acc.name}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={cn(
                        "w-1.5 h-1.5 rounded-full shrink-0",
                        acc.status === "ACTIVE" ? "bg-emerald-500" : "bg-slate-500"
                      )}
                    />
                    <span className="font-medium text-slate-300 truncate">{acc.name}</span>
                    {acc.hasToken && (
                      <span
                        className="text-[9px] px-1 py-0.5 rounded bg-blue-950/60 text-blue-400 border border-blue-900/60 shrink-0"
                        title="Đã cấu hình Facebook Access Token"
                      >
                        API
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] text-slate-500 uppercase group-hover:hidden">
                      {acc.status === "ACTIVE" ? "Hoạt động" : "Tạm dừng"}
                    </span>
                    {canEditAccounts && (
                      <Edit2 className="w-3 h-3 text-slate-400 hidden group-hover:block" />
                    )}
                  </div>
                </div>
              ))}

              {canEditAccounts && (
                <button
                  onClick={openAddModal}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-blue-500 hover:bg-blue-950/20 hover:text-blue-400 transition-colors mt-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Thêm / Kết nối BM
                </button>
              )}
            </div>
          </div>
        </nav>

        {/* Footer info & role badge */}
        <div className="px-4 py-3 border-t border-slate-800 space-y-2">
          <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-800/50 rounded-xl">
            <div className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
            <span className="text-[10px] text-slate-400">
              {t("sidebar.role")} <span className="text-slate-200 font-bold">{userRole}</span>
            </span>
          </div>
          <p className="text-[10px] text-slate-600 text-center">Phiên bản 1.1.0</p>
        </div>
      </aside>

      {/* Modal Cấu hình / Kết nối BM */}
      {modalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="w-full max-w-md bg-[#131a26] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-slate-100">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-white">
                  {editingAccount ? "Cấu hình tài khoản BM" : "Thêm / Kết nối tài khoản BM"}
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Hỗ trợ cả chế độ Giả lập và Facebook Marketing API thật
                </p>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAccount} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Tên gợi nhớ BM <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  value={bmName}
                  onChange={(e) => setBmName(e.target.value)}
                  placeholder="Ví dụ: BM 01 - Chính"
                  required
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Số dư ví</label>
                  <input
                    type="number"
                    value={balance}
                    onChange={(e) => setBalance(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Tiền tệ & Trạng thái</label>
                  <div className="flex gap-2">
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                      className="w-20 px-2 py-2 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-blue-500"
                    >
                      <option value="VND">VND</option>
                      <option value="USD">USD</option>
                    </select>
                    <select
                      value={bmStatus}
                      onChange={(e) => setBmStatus(e.target.value)}
                      className="flex-1 px-2 py-2 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-blue-500"
                    >
                      <option value="ACTIVE">Hoạt động</option>
                      <option value="PAUSED">Tạm dừng</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800 space-y-3">
                <p className="text-[11px] font-semibold text-blue-400 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5" />
                  Kết nối Facebook Graph API (Tùy chọn cho Live Mode)
                </p>

                <div>
                  <label className="block text-slate-400 mb-1">Facebook Ad Account ID</label>
                  <input
                    type="text"
                    value={fbAccountId}
                    onChange={(e) => setFbAccountId(e.target.value)}
                    placeholder="act_1234567890"
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 font-mono focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-slate-400">System User / Long-lived Access Token</label>
                    {editingAccount?.hasToken && !clearToken && (
                      <span className="text-[10px] text-emerald-400 font-semibold">Đã lưu token</span>
                    )}
                  </div>
                  <input
                    type="password"
                    value={accessToken}
                    onChange={(e) => {
                      setAccessToken(e.target.value);
                      if (e.target.value) setClearToken(false);
                    }}
                    placeholder={
                      editingAccount?.hasToken
                        ? "Để trống nếu giữ nguyên token hiện tại"
                        : "EAABwzLixnjYBO..."
                    }
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 font-mono focus:outline-none focus:border-blue-500"
                  />
                  {editingAccount?.hasToken && (
                    <label className="inline-flex items-center gap-1.5 mt-1.5 text-[10px] text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={clearToken}
                        onChange={(e) => setClearToken(e.target.checked)}
                        className="rounded border-slate-700 bg-slate-900"
                      />
                      Xóa Access Token đã lưu
                    </label>
                  )}
                </div>

                {editingAccount?.hasToken && editingAccount.fbAccountId && (
                  <button
                    type="button"
                    onClick={handleSyncFacebook}
                    disabled={syncing}
                    className="w-full flex items-center justify-center gap-2 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl text-blue-400 font-semibold transition-colors disabled:opacity-50"
                  >
                    {syncing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    Đồng bộ chiến dịch từ Facebook ngay
                  </button>
                )}
              </div>

              {modalError && (
                <p className="p-2.5 bg-rose-950/40 border border-rose-900 rounded-xl text-rose-300 text-[11px]">
                  {modalError}
                </p>
              )}
              {modalSuccess && (
                <p className="p-2.5 bg-emerald-950/40 border border-emerald-900 rounded-xl text-emerald-300 text-[11px]">
                  {modalSuccess}
                </p>
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
                {editingAccount ? (
                  <button
                    type="button"
                    onClick={handleDeleteAccount}
                    disabled={saving}
                    className="flex items-center gap-1 px-3 py-2 text-rose-400 hover:bg-rose-950/30 rounded-xl font-semibold transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Xóa BM
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-semibold"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold disabled:opacity-50"
                  >
                    {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Lưu cấu hình
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
