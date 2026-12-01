"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { History, ChevronLeft, ChevronRight, Loader2, Filter } from "lucide-react";
import { cn } from "@/lib/utils";
import Image from "next/image";

type AuditLog = {
  id: string;
  userId: string;
  action: string;
  resource: string;
  resourceId: string | null;
  metadata: unknown;
  createdAt: string;
  user: { id: string; name: string | null; email: string | null; image: string | null };
};

interface AuditClientProps {
  logs: AuditLog[];
  total: number;
  page: number;
  totalPages: number;
  filterAction: string;
  filterResource: string;
  resources: string[];
}

const ACTION_COLORS: Record<string, string> = {
  INVITE_USER: "bg-violet-100 text-violet-700",
  UPDATE_ROLE: "bg-amber-100 text-amber-700",
  UPDATE_STATUS: "bg-blue-100 text-blue-700",
  CREATE: "bg-green-100 text-green-700",
  UPDATE: "bg-sky-100 text-sky-700",
  DELETE: "bg-red-100 text-red-700",
};

export default function AuditClient({
  logs,
  total,
  page,
  totalPages,
  filterAction,
  filterResource,
  resources,
}: AuditClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  function navigate(key: string, value: string) {
    const p = new URLSearchParams(searchParams.toString());
    if (value) p.set(key, value);
    else p.delete(key);
    if (key !== "page") p.delete("page");
    startTransition(() => router.push(`/audit?${p.toString()}`));
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="p-2 bg-slate-100 rounded-xl text-slate-600">
          <History className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-slate-800">Audit Log</h1>
          <p className="text-xs text-slate-500">{total} hoạt động được ghi lại</p>
        </div>
        {isPending && <Loader2 className="w-4 h-4 animate-spin text-slate-400 ml-2" />}
      </div>

      {/* Filters */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 text-xs text-slate-500">
          <Filter className="w-3.5 h-3.5" /> Lọc:
        </div>
        <input
          type="text"
          defaultValue={filterAction}
          placeholder="Hành động..."
          className="px-3 py-1.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          onKeyDown={(e) => {
            if (e.key === "Enter") navigate("action", (e.target as HTMLInputElement).value);
          }}
        />
        <select
          value={filterResource}
          onChange={(e) => navigate("resource", e.target.value)}
          className="px-3 py-1.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">Tất cả resource</option>
          {resources.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        {(filterAction || filterResource) && (
          <button
            onClick={() => startTransition(() => router.push("/audit"))}
            className="px-3 py-1.5 text-xs text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100 rounded-xl transition-colors"
          >
            Xóa filter
          </button>
        )}
      </div>

      {/* Logs */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        {logs.length === 0 ? (
          <div className="py-16 flex flex-col items-center justify-center text-slate-400 gap-2">
            <History className="w-10 h-10" />
            <p className="text-sm">Chưa có audit log nào</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-50">
            {logs.map((log) => {
              const color = ACTION_COLORS[log.action] ?? "bg-slate-100 text-slate-600";
              return (
                <div key={log.id} className="flex items-start gap-4 px-5 py-4 hover:bg-slate-50/50 transition-colors">
                  {/* User avatar */}
                  <div className="flex-shrink-0">
                    {log.user.image ? (
                      <Image src={log.user.image} alt="" width={32} height={32} className="rounded-full" />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-slate-200 flex items-center justify-center text-slate-600 text-xs font-bold">
                        {log.user.name?.[0] ?? "?"}
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium text-slate-800">{log.user.name ?? log.user.email}</span>
                      <span className={cn("px-2 py-0.5 rounded-lg text-xs font-semibold", color)}>
                        {log.action}
                      </span>
                      <span className="text-xs text-slate-400 bg-slate-100 px-2 py-0.5 rounded-lg">
                        {log.resource}{log.resourceId ? ` #${log.resourceId.slice(0, 8)}` : ""}
                      </span>
                    </div>
                    {log.metadata != null && (
                      <p className="text-xs text-slate-400 mt-0.5 font-mono">
                        {JSON.stringify(log.metadata as Record<string, unknown>).slice(0, 120)}
                      </p>
                    )}
                  </div>
                  <span className="text-xs text-slate-400 flex-shrink-0">
                    {new Date(log.createdAt).toLocaleString("vi-VN")}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-5 py-3 border-t border-slate-100">
            <p className="text-xs text-slate-400">{total} records</p>
            <div className="flex gap-1">
              <button
                onClick={() => navigate("page", String(page - 1))}
                disabled={page <= 1}
                className="p-2 rounded-lg hover:bg-slate-100 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 py-1.5 text-sm text-slate-600">{page} / {totalPages}</span>
              <button
                onClick={() => navigate("page", String(page + 1))}
                disabled={page >= totalPages}
                className="p-2 rounded-lg hover:bg-slate-100 disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
