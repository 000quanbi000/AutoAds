"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import { RefreshCw, CheckCircle2 } from "lucide-react";

const AUTO_SYNC_ROUTES = [
  "/dashboard",
  "/campaigns",
  "/launcher",
  "/budgets",
  "/reports",
  "/alerts",
];

// Cooldown 10 phút dùng chung toàn bộ các tab trình duyệt (localStorage) + khóa 3 phút phía server để chống bão Meta API
const AUTO_SYNC_COOLDOWN_MS = 10 * 60 * 1000;
const STORAGE_KEY = "autoads_last_auto_sync_ts";

export function AutoSyncProvider({ userRole }: { userRole: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const syncingRef = useRef(false);

  const [status, setStatus] = useState<"idle" | "syncing" | "done">("idle");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const runBackgroundSync = useCallback(async () => {
    if (syncingRef.current) return;
    if (userRole === "VIEWER") return;

    syncingRef.current = true;
    setStatus("syncing");
    setProgress(null);

    try {
      const listRes = await fetch("/api/facebook/sync-all");
      if (!listRes.ok) {
        setStatus("idle");
        return;
      }
      const listData = await listRes.json().catch(() => ({}));
      const accounts: Array<{ id: string }> = Array.isArray(listData.accounts)
        ? listData.accounts
        : [];

      if (accounts.length === 0) {
        setStatus("idle");
        return;
      }

      setProgress({ done: 0, total: accounts.length });

      const BATCH_SIZE = 20;
      let done = 0;

      for (let i = 0; i < accounts.length; i += BATCH_SIZE) {
        const batch = accounts.slice(i, i + BATCH_SIZE);
        await fetch("/api/facebook/sync-all", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            adAccountIds: batch.map((a) => a.id),
            datePreset: "today",
            background: true,
          }),
        }).catch(() => {});

        done = Math.min(accounts.length, i + batch.length);
        setProgress({ done, total: accounts.length });
      }

      try {
        localStorage.setItem(STORAGE_KEY, String(Date.now()));
      } catch {
        // ignore storage errors
      }

      // Làm mới cả Server Components lẫn Client Components đang mở
      router.refresh();
      window.dispatchEvent(new CustomEvent("autoads:synced"));

      setStatus("done");
      setTimeout(() => {
        setStatus((prev) => (prev === "done" ? "idle" : prev));
      }, 3500);
    } catch {
      setStatus("idle");
    } finally {
      syncingRef.current = false;
    }
  }, [router, userRole]);

  useEffect(() => {
    if (!pathname) return;
    const isTargetPage = AUTO_SYNC_ROUTES.some((r) => pathname.startsWith(r));
    if (!isTargetPage) return;

    let lastTs = 0;
    try {
      lastTs = Number(localStorage.getItem(STORAGE_KEY) || "0") || 0;
    } catch {
      lastTs = 0;
    }

    if (Date.now() - lastTs >= AUTO_SYNC_COOLDOWN_MS) {
      runBackgroundSync();
    }
  }, [pathname, runBackgroundSync]);

  if (status === "idle") return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2.5 rounded-xl border border-slate-700/80 bg-slate-900/95 px-3.5 py-2.5 text-xs font-medium text-slate-100 shadow-2xl backdrop-blur-md">
      {status === "syncing" ? (
        <>
          <RefreshCw className="h-3.5 w-3.5 animate-spin text-blue-400" />
          <span>
            Đang tự cập nhật số liệu mới nhất
            {progress ? ` (${progress.done}/${progress.total} TKQC)...` : "..."}
          </span>
        </>
      ) : (
        <>
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
          <span className="text-emerald-200">
            Đã cập nhật dữ liệu mới nhất ({progress?.total || 0} TKQC)
          </span>
        </>
      )}
    </div>
  );
}
