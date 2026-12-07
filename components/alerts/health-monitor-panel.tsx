"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Activity,
  CreditCard,
  Flame,
  RefreshCw,
  Send,
  CheckCircle2,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface UnhealthyAccount {
  id: string;
  fbAccountId: string;
  name: string;
  fbAccountStatus: number;
  statusLabel: string;
  severity: "ok" | "warning" | "danger";
  balance: number;
  currency: string;
}

interface FatiguedCampaign {
  id: string;
  name: string;
  adAccountName: string;
  frequency: number;
  ctr: number;
  cpm: number;
  spend: number;
  conversions: number;
  severity: "warning" | "danger";
  reason: string;
}

function formatVnd(n: number): string {
  return Math.round(n || 0).toLocaleString("vi-VN") + " đ";
}

export default function HealthMonitorPanel() {
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [totalAccounts, setTotalAccounts] = useState(0);
  const [unhealthyAccounts, setUnhealthyAccounts] = useState<UnhealthyAccount[]>([]);
  const [fatiguedCampaigns, setFatiguedCampaigns] = useState<FatiguedCampaign[]>([]);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/health-scan");
      if (res.ok) {
        const d = await res.json();
        setTotalAccounts(d.totalAccounts || 0);
        setUnhealthyAccounts(Array.isArray(d.unhealthyAccounts) ? d.unhealthyAccounts : []);
        setFatiguedCampaigns(Array.isArray(d.fatiguedCampaigns) ? d.fatiguedCampaigns : []);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSnapshot();
    const onSynced = () => loadSnapshot();
    window.addEventListener("autoads:synced", onSynced);
    return () => window.removeEventListener("autoads:synced", onSynced);
  }, [loadSnapshot]);

  async function handleLiveScan(sendTelegram: boolean) {
    setScanning(true);
    setNotice(null);
    try {
      const res = await fetch("/api/health-scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sendTelegram }),
      });
      const d = await res.json();
      if (!res.ok || !d.ok) {
        setNotice({ type: "error", text: d.error || "Không thể quét sức khỏe tài khoản." });
        return;
      }
      setTotalAccounts(d.totalAccounts || 0);
      setUnhealthyAccounts(Array.isArray(d.unhealthyAccounts) ? d.unhealthyAccounts : []);
      setFatiguedCampaigns(Array.isArray(d.fatiguedCampaigns) ? d.fatiguedCampaigns : []);
      setNotice({
        type: "success",
        text: `Đã quét trực tiếp ${d.checkedAccounts} TKQC trên Facebook: phát hiện ${d.unhealthyAccounts?.length || 0} TKQC lỗi thanh toán/vô hiệu hóa và ${d.fatiguedCampaigns?.length || 0} chiến dịch có dấu hiệu mỏi bài.${
          sendTelegram ? (d.telegramSent > 0 ? " Đã gửi cảnh báo sang Telegram!" : " (Chưa có kênh Telegram hoặc chưa có lỗi nào để gửi).") : ""
        }`,
      });
    } catch {
      setNotice({ type: "error", text: "Lỗi kết nối khi quét sức khỏe tài khoản." });
    } finally {
      setScanning(false);
    }
  }

  return (
    <div className="mb-6 rounded-2xl border border-slate-800 bg-[#1e293b]/60 p-5 shadow-xl backdrop-blur-md space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">
              Sức khỏe TKQC &amp; Phát hiện Mỏi bài (Creative Fatigue)
            </h2>
            <p className="text-xs text-slate-400">
              Theo dõi TKQC bị vô hiệu hóa / nợ thẻ (`DISABLED`, `UNSETTLED`) và chiến dịch có Tần suất (`Frequency ≥ 2.2`) tăng cao.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleLiveScan(false)}
            disabled={scanning}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", scanning && "animate-spin")} />
            Quét sức khỏe TKQC ngay
          </button>

          <button
            type="button"
            onClick={() => handleLiveScan(true)}
            disabled={scanning}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 text-xs font-semibold text-sky-300 hover:bg-sky-500/20 disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" />
            Quét &amp; Gửi Telegram
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={cn(
            "flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs",
            notice.type === "success"
              ? "border-emerald-800 bg-emerald-950/50 text-emerald-200"
              : "border-rose-800 bg-rose-950/50 text-rose-200"
          )}
        >
          {notice.type === "success" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {loading ? (
        <div className="py-8 text-center text-xs text-slate-400">
          <Loader2 className="mx-auto mb-1.5 h-5 w-5 animate-spin text-blue-400" />
          Đang phân tích sức khỏe tài khoản &amp; tần suất hiển thị...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Cột 1: TKQC lỗi thanh toán / vô hiệu hóa */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-200">
                <CreditCard className="h-4 w-4 text-rose-400" />
                Tình trạng TKQC ({totalAccounts} TK)
              </span>
              <span
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                  unhealthyAccounts.length > 0
                    ? "bg-rose-500/20 text-rose-300"
                    : "bg-emerald-500/20 text-emerald-300"
                )}
              >
                {unhealthyAccounts.length > 0
                  ? `${unhealthyAccounts.length} TK gặp sự cố`
                  : "Tất cả khỏe mạnh"}
              </span>
            </div>

            {unhealthyAccounts.length === 0 ? (
              <p className="text-xs text-slate-400">
                ✅ Chưa phát hiện tài khoản nào bị vô hiệu hóa hay nợ thẻ. Bấm <strong>Quét sức khỏe TKQC ngay</strong> để kiểm tra trực tiếp trên Facebook.
              </p>
            ) : (
              <div className="max-h-56 space-y-2 overflow-auto pr-1">
                {unhealthyAccounts.map((acc) => (
                  <div
                    key={acc.fbAccountId}
                    className="flex items-center justify-between gap-2 rounded-lg border border-rose-900/50 bg-rose-950/25 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-white">{acc.name}</p>
                      <p className="text-[11px] font-mono text-slate-400">{acc.fbAccountId}</p>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold",
                        acc.severity === "danger"
                          ? "bg-rose-500/20 text-rose-300"
                          : "bg-amber-500/20 text-amber-300"
                      )}
                    >
                      {acc.statusLabel}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Cột 2: Chiến dịch có dấu hiệu mỏi bài (Frequency cao) */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-200">
                <Flame className="h-4 w-4 text-amber-400" />
                Cảnh báo Mỏi bài (Frequency ≥ 2.2)
              </span>
              <span
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                  fatiguedCampaigns.length > 0
                    ? "bg-amber-500/20 text-amber-300"
                    : "bg-emerald-500/20 text-emerald-300"
                )}
              >
                {fatiguedCampaigns.length > 0
                  ? `${fatiguedCampaigns.length} chiến dịch`
                  : "Chưa có bài mỏi"}
              </span>
            </div>

            {fatiguedCampaigns.length === 0 ? (
              <p className="text-xs text-slate-400">
                ✅ Các chiến dịch đang có tần suất hiển thị bình thường (&lt; 2.2). Chỉ số Frequency, CTR, CPM được tự động cập nhật sau mỗi lần đồng bộ Facebook.
              </p>
            ) : (
              <div className="max-h-56 space-y-2 overflow-auto pr-1">
                {fatiguedCampaigns.slice(0, 15).map((c) => (
                  <div
                    key={c.id}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-xs",
                      c.severity === "danger"
                        ? "border-rose-900/50 bg-rose-950/25"
                        : "border-amber-900/50 bg-amber-950/20"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate font-semibold text-white">{c.name}</p>
                      <span
                        className={cn(
                          "shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold",
                          c.severity === "danger"
                            ? "bg-rose-500/20 text-rose-300"
                            : "bg-amber-500/20 text-amber-300"
                        )}
                      >
                        Freq: {c.frequency.toFixed(2)}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {c.adAccountName} • CTR: <strong className="text-slate-200">{c.ctr.toFixed(2)}%</strong> • CPM: <strong className="text-slate-200">{formatVnd(c.cpm)}</strong> • Tiêu: <strong className="text-white">{formatVnd(c.spend)}</strong>
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
