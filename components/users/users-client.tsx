"use client";

import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import {
  Users,
  Search,
  Shield,
  UserCheck,
  UserX,
  Mail,
  ChevronLeft,
  ChevronRight,
  Plus,
  X,
  Clock,
  Loader2,
  CheckCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";

type User = {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
  role: string;
  active: boolean;
  createdAt: string;
};

type Invitation = {
  id: string;
  email: string;
  role: string;
  token: string;
  expiresAt: string;
  accepted: boolean;
  createdAt: string;
};

interface UsersClientProps {
  users: User[];
  total: number;
  page: number;
  totalPages: number;
  search: string;
  pendingInvites: number;
  invitations: Invitation[];
}

const ROLE_COLORS: Record<string, string> = {
  ADMIN: "bg-rose-100 text-rose-700 border border-rose-200",
  USER: "bg-blue-100 text-blue-700 border border-blue-200",
  VIEWER: "bg-slate-100 text-slate-600 border border-slate-200",
};

const ROLES = ["ADMIN", "USER", "VIEWER"];

export default function UsersClient({
  users,
  total,
  page,
  totalPages,
  search,
  pendingInvites,
  invitations,
}: UsersClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("USER");
  const [inviting, setInviting] = useState(false);
  const [inviteResult, setInviteResult] = useState<{ success?: string; error?: string } | null>(null);

  const [updatingId, setUpdatingId] = useState<string | null>(null);

  function navigate(key: string, value: string) {
    const p = new URLSearchParams(searchParams.toString());
    p.set(key, value);
    if (key !== "page") p.set("page", "1");
    startTransition(() => router.push(`/users?${p.toString()}`));
  }

  async function updateUser(id: string, data: { role?: string; active?: boolean }) {
    setUpdatingId(id);
    try {
      await fetch("/api/users", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...data }),
      });
      router.refresh();
    } finally {
      setUpdatingId(null);
    }
  }

  async function sendInvite() {
    if (!inviteEmail.trim()) return;
    setInviting(true);
    setInviteResult(null);
    try {
      const res = await fetch("/api/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
      });
      const data = await res.json();
      if (res.ok) {
        setInviteResult({
          success: data.emailSent
            ? `Đã gửi email mời đến ${inviteEmail}!`
            : `Đã tạo lời mời. Link: /invite/accept?token=${data.invitation.token}`,
        });
        setInviteEmail("");
        router.refresh();
      } else {
        setInviteResult({ error: data.error ?? "Lỗi không xác định" });
      }
    } finally {
      setInviting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-slate-100 rounded-xl text-slate-600">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-800">Quản lý thành viên</h1>
            <p className="text-xs text-slate-500">{total} người dùng • {pendingInvites} lời mời đang chờ</p>
          </div>
        </div>
        <button
          onClick={() => { setShowInviteModal(true); setInviteResult(null); }}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors"
        >
          <Plus className="w-4 h-4" />
          Mời thành viên
        </button>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <input
          type="text"
          defaultValue={search}
          placeholder="Tìm theo tên hoặc email..."
          className="w-full pl-9 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          onKeyDown={(e) => {
            if (e.key === "Enter") navigate("search", (e.target as HTMLInputElement).value);
          }}
        />
        {isPending && <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-slate-400" />}
      </div>

      {/* Users table */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-xs text-slate-500 bg-slate-50">
              <th className="px-5 py-3 text-left font-semibold">Người dùng</th>
              <th className="px-5 py-3 text-left font-semibold">Vai trò</th>
              <th className="px-5 py-3 text-left font-semibold">Trạng thái</th>
              <th className="px-5 py-3 text-left font-semibold">Tham gia</th>
              <th className="px-5 py-3 text-right font-semibold">Hành động</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {users.map((user) => (
              <tr key={user.id} className="hover:bg-slate-50/50 transition-colors">
                <td className="px-5 py-3.5">
                  <div className="flex items-center gap-3">
                    {user.image ? (
                      <Image src={user.image} alt="" width={32} height={32} className="rounded-full" />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-slate-200 flex items-center justify-center text-slate-600 text-xs font-bold">
                        {user.name?.[0] ?? "?"}
                      </div>
                    )}
                    <div>
                      <p className="font-medium text-slate-800">{user.name ?? "—"}</p>
                      <p className="text-xs text-slate-400">{user.email}</p>
                    </div>
                  </div>
                </td>
                <td className="px-5 py-3.5">
                  <select
                    value={user.role}
                    disabled={updatingId === user.id}
                    onChange={(e) => updateUser(user.id, { role: e.target.value })}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer focus:outline-none",
                      ROLE_COLORS[user.role]
                    )}
                  >
                    {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </td>
                <td className="px-5 py-3.5">
                  <button
                    onClick={() => updateUser(user.id, { active: !user.active })}
                    disabled={updatingId === user.id}
                    className={cn(
                      "flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors",
                      user.active
                        ? "bg-green-100 text-green-700 hover:bg-green-200"
                        : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                    )}
                  >
                    {updatingId === user.id ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : user.active ? (
                      <UserCheck className="w-3 h-3" />
                    ) : (
                      <UserX className="w-3 h-3" />
                    )}
                    {user.active ? "Hoạt động" : "Tạm khóa"}
                  </button>
                </td>
                <td className="px-5 py-3.5 text-xs text-slate-400">
                  {new Date(user.createdAt).toLocaleDateString("vi-VN")}
                </td>
                <td className="px-5 py-3.5 text-right">
                  <Shield className="w-4 h-4 text-slate-300 inline" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-5 py-3 border-t border-slate-100">
            <p className="text-xs text-slate-400">{total} người dùng</p>
            <div className="flex gap-1">
              <button
                onClick={() => navigate("page", String(page - 1))}
                disabled={page <= 1}
                className="p-2 rounded-lg hover:bg-slate-100 disabled:opacity-40 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 py-1.5 text-sm text-slate-600">{page} / {totalPages}</span>
              <button
                onClick={() => navigate("page", String(page + 1))}
                disabled={page >= totalPages}
                className="p-2 rounded-lg hover:bg-slate-100 disabled:opacity-40 transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Pending invitations */}
      {invitations.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <h2 className="font-semibold text-slate-800 text-sm">Lời mời đang chờ</h2>
          </div>
          <div className="divide-y divide-slate-50">
            {invitations.filter((inv) => !inv.accepted).slice(0, 10).map((inv) => {
              const expired = new Date(inv.expiresAt) < new Date();
              return (
                <div key={inv.id} className="flex items-center justify-between px-5 py-3">
                  <div className="flex items-center gap-3">
                    <Mail className="w-4 h-4 text-slate-400" />
                    <div>
                      <p className="text-sm font-medium text-slate-700">{inv.email}</p>
                      <p className="text-xs text-slate-400">Role: {inv.role}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={cn(
                      "flex items-center gap-1 text-xs px-2 py-0.5 rounded-lg",
                      expired ? "bg-red-100 text-red-600" : "bg-amber-100 text-amber-700"
                    )}>
                      <Clock className="w-3 h-3" />
                      {expired ? "Hết hạn" : `HH: ${new Date(inv.expiresAt).toLocaleDateString("vi-VN")}`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Invite Modal */}
      {showInviteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold text-slate-800">Mời thành viên mới</h2>
              <button onClick={() => setShowInviteModal(false)} className="p-2 rounded-xl hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Email</label>
                <input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="example@email.com"
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Vai trò</label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>

              {inviteResult && (
                <div className={cn(
                  "p-3 rounded-xl text-sm",
                  inviteResult.success ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"
                )}>
                  {inviteResult.success ?? inviteResult.error}
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  onClick={() => setShowInviteModal(false)}
                  className="flex-1 px-4 py-2.5 border border-slate-200 text-slate-700 rounded-xl text-sm hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  onClick={sendInvite}
                  disabled={inviting || !inviteEmail.trim()}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 disabled:opacity-60"
                >
                  {inviting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
                  Gửi lời mời
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
