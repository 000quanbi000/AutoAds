"use client";

import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Users,
  Search,
  UserCheck,
  UserX,
  ChevronLeft,
  ChevronRight,
  Plus,
  X,
  Loader2,
  CheckCircle,
  AlertCircle,
  KeyRound,
} from "lucide-react";
import { cn } from "@/lib/utils";

type UserItem = {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
  role: string;
  active: boolean;
  adAccountsCount: number;
  createdAt: string;
};

interface UsersClientProps {
  users: UserItem[];
  currentUserId: string;
  total: number;
  page: number;
  totalPages: number;
  search: string;
}

const ROLES = [
  { value: "USER", label: "Nhân sự Ads (USER)" },
  { value: "ADMIN", label: "Quản trị viên (ADMIN)" },
  { value: "VIEWER", label: "Chỉ xem (VIEWER)" },
];

export default function UsersClient({
  users,
  currentUserId,
  total,
  page,
  totalPages,
  search,
}: UsersClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();

  const [searchInput, setSearchInput] = useState(search);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Create Staff Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState("USER");
  const [creating, setCreating] = useState(false);

  // Reset Password Modal
  const [resetTarget, setResetTarget] = useState<UserItem | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState("");
  const [resetting, setResetting] = useState(false);

  function navigate(key: string, value: string) {
    const p = new URLSearchParams(searchParams.toString());
    if (value) p.set(key, value);
    else p.delete(key);
    if (key !== "page") p.set("page", "1");
    startTransition(() => router.push(`/users?${p.toString()}`));
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    if (!newEmail.trim() || !newPassword.trim()) return;

    setCreating(true);
    setNotice(null);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName.trim(),
          email: newEmail.trim(),
          password: newPassword.trim(),
          role: newRole,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "error", text: data.error || "Không thể tạo tài khoản." });
        return;
      }

      setNotice({
        type: "success",
        text: `Đã tạo tài khoản cho ${data.name} (${data.email}) thành công! Nhân sự có thể đăng nhập ngay.`,
      });
      setShowCreateModal(false);
      setNewName("");
      setNewEmail("");
      setNewPassword("");
      setNewRole("USER");
      router.refresh();
    } catch {
      setNotice({ type: "error", text: "Lỗi kết nối máy chủ." });
    } finally {
      setCreating(false);
    }
  }

  async function updateUser(id: string, data: { role?: string; active?: boolean }) {
    setUpdatingId(id);
    setNotice(null);
    try {
      const res = await fetch("/api/users", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...data }),
      });
      if (res.ok) {
        router.refresh();
      } else {
        const err = await res.json();
        setNotice({ type: "error", text: err.error || "Cập nhật thất bại." });
      }
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget || !resetPasswordVal.trim()) return;

    setResetting(true);
    setNotice(null);
    try {
      const res = await fetch("/api/users", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: resetTarget.id,
          newPassword: resetPasswordVal.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "error", text: data.error || "Đổi mật khẩu thất bại." });
        return;
      }
      setNotice({
        type: "success",
        text: `Đã đặt lại mật khẩu mới cho ${resetTarget.email}!`,
      });
      setResetTarget(null);
      setResetPasswordVal("");
      router.refresh();
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="space-y-6 max-w-5xl text-slate-100">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-blue-500/10 border border-blue-500/20 rounded-xl text-blue-400">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold">Quản lý nhân sự nội bộ</h1>
            <p className="text-xs text-slate-400">
              Cấp tài khoản cho nhân sự chạy Ads — mỗi nhân sự chỉ thấy &amp; quản lý BM của riêng mình
            </p>
          </div>
        </div>

        <button
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl shadow-lg shadow-blue-600/20 transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Cấp tài khoản nhân sự
        </button>
      </div>

      {notice && (
        <div
          className={cn(
            "p-3.5 rounded-xl border text-xs flex items-center gap-2",
            notice.type === "success"
              ? "bg-emerald-950/40 border-emerald-800 text-emerald-300"
              : "bg-rose-950/40 border-rose-800 text-rose-300"
          )}
        >
          {notice.type === "success" ? (
            <CheckCircle className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Search bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          navigate("search", searchInput.trim());
        }}
        className="flex items-center gap-2"
      >
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Tìm theo tên hoặc email nhân sự..."
            className="w-full pl-10 pr-4 py-2.5 bg-[#131a26] border border-slate-800 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>
        <button
          type="submit"
          className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold cursor-pointer"
        >
          Tìm
        </button>
        <span className="text-xs text-slate-500 ml-auto hidden sm:inline">
          Tổng: <strong className="text-slate-300">{total}</strong> tài khoản
        </span>
      </form>

      {/* Users table */}
      <div className="bg-[#131a26] border border-slate-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px] font-semibold bg-slate-900/40">
                <th className="px-4 py-3.5">Nhân sự</th>
                <th className="px-3 py-3.5 text-center">BM quản lý</th>
                <th className="px-3 py-3.5">Vai trò</th>
                <th className="px-3 py-3.5 text-center">Trạng thái</th>
                <th className="px-4 py-3.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                    Chưa có nhân sự nào khớp bộ lọc.
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isSelf = u.id === currentUserId;
                  return (
                    <tr key={u.id} className="hover:bg-slate-800/20">
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-slate-200">
                          {u.name || "Chưa đặt tên"}{" "}
                          {isSelf && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-950 text-blue-400 ml-1">
                              Bạn
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-400">{u.email}</p>
                      </td>
                      <td className="px-3 py-3.5 text-center">
                        <span className="px-2 py-0.5 rounded-lg bg-slate-800 text-slate-300 font-bold tabular-nums">
                          {u.adAccountsCount} BM
                        </span>
                      </td>
                      <td className="px-3 py-3.5">
                        <select
                          value={u.role}
                          disabled={isSelf || updatingId === u.id}
                          onChange={(e) => updateUser(u.id, { role: e.target.value })}
                          className="px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-slate-200 focus:outline-none focus:border-blue-500 disabled:opacity-50"
                        >
                          {ROLES.map((r) => (
                            <option key={r.value} value={r.value}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-3.5 text-center">
                        <span
                          className={cn(
                            "px-2.5 py-0.5 rounded-full text-[10px] font-bold",
                            u.active
                              ? "bg-emerald-950/60 text-emerald-400 border border-emerald-900"
                              : "bg-rose-950/60 text-rose-400 border border-rose-900"
                          )}
                        >
                          {u.active ? "Đang hoạt động" : "Đã khóa"}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => {
                              setResetTarget(u);
                              setResetPasswordVal("");
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-[11px] font-semibold cursor-pointer"
                            title="Đặt lại mật khẩu cho nhân sự này"
                          >
                            <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                            Đổi MK
                          </button>

                          {!isSelf && (
                            <button
                              onClick={() => updateUser(u.id, { active: !u.active })}
                              disabled={updatingId === u.id}
                              className={cn(
                                "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer",
                                u.active
                                  ? "bg-rose-950/40 hover:bg-rose-900/40 border border-rose-900/50 text-rose-400"
                                  : "bg-emerald-950/40 hover:bg-emerald-900/40 border border-emerald-900/50 text-emerald-400"
                              )}
                            >
                              {u.active ? (
                                <>
                                  <UserX className="w-3.5 h-3.5" />
                                  Khóa
                                </>
                              ) : (
                                <>
                                  <UserCheck className="w-3.5 h-3.5" />
                                  Mở
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
            <span>
              Trang {page} / {totalPages}
            </span>
            <div className="flex gap-1.5">
              <button
                disabled={page <= 1}
                onClick={() => navigate("page", String(page - 1))}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                disabled={page >= totalPages}
                onClick={() => navigate("page", String(page + 1))}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal: Cấp tài khoản nhân sự mới */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="w-full max-w-md bg-[#131a26] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white">Cấp tài khoản nhân sự mới</h3>
              <button
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Họ và tên nhân sự</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ví dụ: Nguyễn Văn A - Team Nâng Mũi"
                  className="w-full px-3 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Email đăng nhập</label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="nhanvien@congty.com"
                  className="w-full px-3 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Mật khẩu (tối thiểu 6 ký tự)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Nhập mật khẩu cấp cho nhân sự..."
                  className="w-full px-3 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Vai trò</label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-blue-500"
                >
                  {ROLES.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-slate-500 mt-1">
                  • <strong>USER</strong>: Chỉ thấy và kết nối các BM/chiến dịch của riêng mình.
                  <br />• <strong>ADMIN</strong>: Xem được tổng hợp toàn công ty và cấp tài khoản.
                </p>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-semibold"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold disabled:opacity-50"
                >
                  {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Tạo tài khoản
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Đặt lại mật khẩu */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-[#131a26] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white">Đổi mật khẩu nhân sự</h3>
              <button
                onClick={() => setResetTarget(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleResetPassword} className="p-5 space-y-4 text-xs">
              <p className="text-slate-400">
                Đặt mật khẩu mới cho <strong className="text-white">{resetTarget.email}</strong>:
              </p>
              <input
                type="password"
                required
                minLength={6}
                value={resetPasswordVal}
                onChange={(e) => setResetPasswordVal(e.target.value)}
                placeholder="Mật khẩu mới (tối thiểu 6 ký tự)..."
                className="w-full px-3 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-blue-500"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl font-semibold"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={resetting}
                  className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold disabled:opacity-50"
                >
                  {resetting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Lưu mật khẩu
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
