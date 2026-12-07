"use client";

import { useState, useEffect } from "react";
import {
  Settings,
  RefreshCw,
  CheckCircle,
  Loader2,
  Database,
  AlertCircle,
  Link2,
  Search,
  KeyRound,
  ShieldCheck,
  ExternalLink,
  Mail,
  BellRing,
  Plus,
  Trash2,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import TwoFactorCard from "@/components/settings/two-factor-card";
import TelegramCard from "@/components/settings/telegram-card";

interface ConnectedAccount {
  id: string;
  name: string;
  fbAccountId: string | null;
  status: string;
  currency: string;
  balance: number;
  hasToken: boolean;
}

interface DiscoveredAccount {
  fbAccountId: string;
  name: string;
  status: "ACTIVE" | "PAUSED";
  currency: string;
  balance: number;
  amountSpent: number;
}

interface SettingsClientProps {
  isAdmin: boolean;
  stats: {
    adAccountsCount: number;
    campaignsCount: number;
    rulesCount: number;
    schedulesCount: number;
    alertsCount: number;
    logsCount: number;
  };
  fbConfig: {
    isLiveMode: boolean;
    hasOAuthApp: boolean;
    connectedAccounts: ConnectedAccount[];
  };
  monitorConfig: {
    highCpaVnd: number;
    noPurchaseSpendVnd: number;
    alertEmailTo: string;
    hasResendKey: boolean;
    hasGmailSmtp: boolean;
    hasCronSecret: boolean;
    isSandboxSender: boolean;
    initialRecipients: Array<{
      id: string;
      email: string;
      name: string | null;
      enabled: boolean;
    }>;
  };
}

export default function SettingsClient({
  isAdmin,
  stats,
  fbConfig,
  monitorConfig,
}: SettingsClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Seed states
  const [seeding, setSeeding] = useState(false);
  const [seedDone, setSeedDone] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // Facebook Connection states
  const [fbToken, setFbToken] = useState("");
  const [discovering, setDiscovering] = useState(false);
  const [importing, setImporting] = useState(false);
  const [syncingAccountId, setSyncingAccountId] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [syncAllProgress, setSyncAllProgress] = useState<{
    done: number;
    total: number;
    campaigns: number;
  } | null>(null);
  const [fbUser, setFbUser] = useState<{ id: string; name: string } | null>(null);
  const [discoveredAccounts, setDiscoveredAccounts] = useState<DiscoveredAccount[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [fbNotice, setFbNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // CPA Monitor test states
  const [highCpaInput, setHighCpaInput] = useState(String(monitorConfig.highCpaVnd));
  const [noBuySpendInput, setNoBuySpendInput] = useState(String(monitorConfig.noPurchaseSpendVnd));
  const [runningMonitor, setRunningMonitor] = useState(false);

  // Alert Recipients states
  const [recipients, setRecipients] = useState(monitorConfig.initialRecipients);
  const [newRecipientEmail, setNewRecipientEmail] = useState("");
  const [newRecipientName, setNewRecipientName] = useState("");
  const [addingRecipient, setAddingRecipient] = useState(false);
  const [recipientError, setRecipientError] = useState<string | null>(null);
  const [monitorResult, setMonitorResult] = useState<{
    type: "success" | "error";
    text: string;
    violations?: Array<{
      campaignName: string;
      adAccountName: string;
      spend: number;
      conversions: number;
      cpa: number;
      reasonLabel: string;
    }>;
  } | null>(null);

  useEffect(() => {
    const connected = searchParams.get("fb_connected");
    const campaigns = searchParams.get("fb_campaigns");
    const fbError = searchParams.get("fb_error");

    if (connected) {
      const needSync = searchParams.get("need_sync");
      setFbNotice({
        type: "success",
        text: needSync
          ? `Kết nối Facebook OAuth thành công ${connected} tài khoản quảng cáo! Bấm nút "Đồng bộ nhanh tất cả BM" bên dưới để kéo số liệu chiến dịch.`
          : `Kết nối Facebook OAuth thành công ${connected} tài khoản quảng cáo và đồng bộ ${campaigns || 0} chiến dịch thật!`,
      });
    } else if (fbError) {
      const readableError =
        fbError === "missing_app_config"
          ? "Chưa khai báo FACEBOOK_APP_ID và FACEBOOK_APP_SECRET trong file .env.local. Bạn có thể dùng cách dán Access Token ngay bên dưới."
          : fbError === "invalid_state"
          ? "Phiên xác thực OAuth đã hết hạn. Vui lòng thử kết nối lại."
          : `Lỗi kết nối Facebook: ${fbError}`;
      setFbNotice({ type: "error", text: readableError });
    }
  }, [searchParams]);

  async function handleDiscoverAccounts(e: React.FormEvent) {
    e.preventDefault();
    if (!fbToken.trim()) return;

    setDiscovering(true);
    setFbNotice(null);
    setDiscoveredAccounts([]);
    setFbUser(null);

    try {
      const res = await fetch("/api/facebook/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "discover",
          accessToken: fbToken.trim(),
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        setFbNotice({
          type: "error",
          text: data.error || "Không thể xác thực Token Facebook.",
        });
        return;
      }

      setFbUser(data.user || null);
      const list: DiscoveredAccount[] = data.accounts || [];
      setDiscoveredAccounts(list);
      setSelectedIds(new Set(list.map((a) => a.fbAccountId)));

      if (list.length === 0) {
        setFbNotice({
          type: "error",
          text: `Xác thực thành công (${data.user?.name}), nhưng Token này chưa được gán quyền vào tài khoản quảng cáo (Ad Account) nào.`,
        });
      } else {
        setFbNotice({
          type: "success",
          text: `Xác thực thành công tài khoản "${data.user?.name}" — tìm thấy ${list.length} tài khoản quảng cáo Facebook!`,
        });
      }
    } catch {
      setFbNotice({ type: "error", text: "Lỗi kết nối máy chủ khi kiểm tra Token." });
    } finally {
      setDiscovering(false);
    }
  }

  function toggleSelectAccount(fbId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(fbId)) next.delete(fbId);
      else next.add(fbId);
      return next;
    });
  }

  async function handleImportSelected() {
    const accountsToImport = discoveredAccounts.filter((a) => selectedIds.has(a.fbAccountId));
    if (accountsToImport.length === 0) return;

    setImporting(true);
    setFbNotice(null);

    try {
      const res = await fetch("/api/facebook/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "import",
          accessToken: fbToken.trim(),
          accounts: accountsToImport,
          syncNow: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setFbNotice({
          type: "error",
          text: data.error || "Nhập tài khoản thất bại.",
        });
        return;
      }

      setFbNotice({
        type: "success",
        text: `Đã kết nối & mã hóa Token cho ${data.importedCount} tài khoản BM, đồng bộ thành công ${data.totalCampaigns} chiến dịch thật từ Facebook!`,
      });
      setFbToken("");
      setDiscoveredAccounts([]);
      router.refresh();
    } catch {
      setFbNotice({ type: "error", text: "Lỗi kết nối khi nhập tài khoản Facebook." });
    } finally {
      setImporting(false);
    }
  }

  async function handleSyncSingleAccount(accountId: string, accountName: string) {
    setSyncingAccountId(accountId);
    setFbNotice(null);
    try {
      const res = await fetch(`/api/ad-accounts/${accountId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ syncNow: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFbNotice({
          type: "error",
          text: `Đồng bộ "${accountName}" thất bại: ${data.error}`,
        });
      } else {
        setFbNotice({
          type: "success",
          text: `Đã đồng bộ thành công ${data.syncedCount ?? 0} chiến dịch mới nhất cho "${accountName}"!`,
        });
        router.refresh();
      }
    } catch {
      setFbNotice({ type: "error", text: "Lỗi kết nối khi đồng bộ chiến dịch." });
    } finally {
      setSyncingAccountId(null);
    }
  }

  async function handleSyncAllChunked() {
    const targetAccounts = realApiAccounts;
    if (targetAccounts.length === 0) return;

    setSyncingAll(true);
    setFbNotice(null);
    setSyncAllProgress({ done: 0, total: targetAccounts.length, campaigns: 0 });

    const BATCH_SIZE = 3;
    const batches: string[][] = [];
    for (let i = 0; i < targetAccounts.length; i += BATCH_SIZE) {
      batches.push(targetAccounts.slice(i, i + BATCH_SIZE).map((a) => a.id));
    }

    let done = 0;
    let totalCampaigns = 0;
    let idx = 0;

    const worker = async () => {
      while (idx < batches.length) {
        const batch = batches[idx++];
        try {
          const res = await fetch("/api/facebook/sync-all", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ adAccountIds: batch, datePreset: "today" }),
          });
          if (res.ok) {
            const data = await res.json();
            totalCampaigns += data.totalCampaigns || 0;
          }
        } catch {
          // continue next batch
        }
        done += batch.length;
        setSyncAllProgress({
          done: Math.min(done, targetAccounts.length),
          total: targetAccounts.length,
          campaigns: totalCampaigns,
        });
      }
    };

    await worker();
    setSyncingAll(false);
    setFbNotice({
      type: "success",
      text: `Đã đồng bộ xong ${targetAccounts.length} tài khoản BM (${totalCampaigns} chiến dịch hôm nay)! Bạn có thể sang trang Báo cáo để đối chiếu ngay.`,
    });
    router.refresh();
  }

  async function handleAddRecipient(e: React.FormEvent) {
    e.preventDefault();
    if (!newRecipientEmail.trim()) return;
    setAddingRecipient(true);
    setRecipientError(null);
    try {
      const res = await fetch("/api/alert-recipients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: newRecipientEmail.trim(),
          name: newRecipientName.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRecipientError(data.error || "Không thể thêm email.");
        return;
      }
      setRecipients((prev) => [...prev, data]);
      setNewRecipientEmail("");
      setNewRecipientName("");
    } catch {
      setRecipientError("Lỗi kết nối máy chủ.");
    } finally {
      setAddingRecipient(false);
    }
  }

  async function handleToggleRecipient(id: string, currentEnabled: boolean) {
    setRecipients((prev) =>
      prev.map((r) => (r.id === id ? { ...r, enabled: !currentEnabled } : r))
    );
    try {
      const res = await fetch("/api/alert-recipients", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, enabled: !currentEnabled }),
      });
      if (!res.ok) {
        setRecipients((prev) =>
          prev.map((r) => (r.id === id ? { ...r, enabled: currentEnabled } : r))
        );
      }
    } catch {
      setRecipients((prev) =>
        prev.map((r) => (r.id === id ? { ...r, enabled: currentEnabled } : r))
      );
    }
  }

  async function handleDeleteRecipient(id: string) {
    setRecipients((prev) => prev.filter((r) => r.id !== id));
    try {
      await fetch(`/api/alert-recipients?id=${id}`, { method: "DELETE" });
    } catch {
      router.refresh();
    }
  }

  async function handleRunCpaMonitor(syncFromFacebook: boolean) {
    setRunningMonitor(true);
    setMonitorResult(null);
    try {
      const res = await fetch("/api/cron/cpa-monitor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          syncFromFacebook,
          forceNotify: true,
          highCpaVnd: parseInt(highCpaInput, 10) || monitorConfig.highCpaVnd,
          noPurchaseSpendVnd: parseInt(noBuySpendInput, 10) || monitorConfig.noPurchaseSpendVnd,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setMonitorResult({
          type: "error",
          text: data.error || "Quét cảnh báo thất bại.",
        });
        return;
      }

      const emailMsg =
        data.violationsCount === 0
          ? "Không có chiến dịch nào vượt ngưỡng."
          : data.email?.sent
          ? `Đã gửi email cảnh báo về ${data.email.to}!`
          : `Đã lưu cảnh báo trong App (chưa gửi được Gmail: ${data.email?.reason || "chưa cấu hình RESEND_API_KEY"}).`;

      setMonitorResult({
        type: "success",
        text: `Đã quét ${data.checkedCampaigns} chiến dịch có chi tiêu — phát hiện ${data.violationsCount} chiến dịch vượt ngưỡng. ${emailMsg}`,
        violations: data.violations || [],
      });
      router.refresh();
    } catch {
      setMonitorResult({ type: "error", text: "Lỗi kết nối khi chạy quét cảnh báo CPA." });
    } finally {
      setRunningMonitor(false);
    }
  }

  async function handleSeed() {
    if (
      !confirm(
        "Hành động này sẽ XÓA TOÀN BỘ dữ liệu hiện tại trong cơ sở dữ liệu và khởi tạo lại dữ liệu mẫu của AutoAds. Bạn có chắc chắn muốn tiếp tục?"
      )
    ) {
      return;
    }

    setSeeding(true);
    setMessage(null);
    try {
      const res = await fetch("/api/simulator/seed", {
        method: "POST",
      });
      if (res.ok) {
        setSeedDone(true);
        setMessage("Khởi tạo dữ liệu mẫu thành công! Đang tải lại trang...");
        setTimeout(() => {
          router.refresh();
          window.location.reload();
        }, 1500);
      } else {
        setMessage("Có lỗi xảy ra khi khởi tạo dữ liệu.");
      }
    } catch (error) {
      setMessage("Có lỗi xảy ra: " + (error instanceof Error ? error.message : String(error)));
    } finally {
      setSeeding(false);
    }
  }

  const realApiAccounts = fbConfig.connectedAccounts.filter((a) => a.hasToken && a.fbAccountId);

  return (
    <div className="space-y-6 max-w-5xl text-slate-100">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-blue-500/10 border border-blue-500/20 rounded-xl text-blue-400">
            <Settings className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold">Cấu hình hệ thống & Kết nối Facebook Ads</h1>
            <p className="text-xs text-slate-400">
              Kết nối tài khoản quảng cáo thật (Meta Marketing API) hoặc quản lý dữ liệu giả lập
            </p>
          </div>
        </div>

        <span
          className={cn(
            "px-3 py-1.5 rounded-full text-xs font-bold border flex items-center gap-1.5",
            fbConfig.isLiveMode
              ? "bg-emerald-950/50 border-emerald-800 text-emerald-400"
              : "bg-blue-950/50 border-blue-800 text-blue-400"
          )}
        >
          <span
            className={cn(
              "w-2 h-2 rounded-full animate-pulse",
              fbConfig.isLiveMode ? "bg-emerald-400" : "bg-blue-400"
            )}
          />
          {fbConfig.isLiveMode ? "FACEBOOK_MODE = LIVE" : "FACEBOOK_MODE = SIMULATOR"}
        </span>
      </div>

      {/* ── PHẦN 1: TRUNG TÂM KẾT NỐI FACEBOOK ADS THẬT ── */}
      <TwoFactorCard />
      <TelegramCard />

      <div className="bg-[#1e293b]/50 backdrop-blur-md rounded-2xl border border-blue-900/50 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white font-black text-xl shadow-lg shadow-blue-600/30">
              f
            </div>
            <div>
              <h2 className="font-bold text-sm text-white">
                Kết nối tài khoản quảng cáo Facebook (Meta Marketing API v20.0)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Token được mã hóa chuẩn <strong className="text-slate-200">AES-256-GCM</strong> trước khi lưu Database
              </p>
            </div>
          </div>

          <a
            href="/api/facebook/oauth/start"
            className={cn(
              "inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-colors shrink-0",
              fbConfig.hasOAuthApp
                ? "bg-[#1877F2] hover:bg-[#166fe5] text-white shadow-lg shadow-blue-600/20"
                : "bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
            )}
          >
            <Link2 className="w-4 h-4" />
            Kết nối 1-Click (Facebook OAuth)
          </a>
        </div>

        {fbNotice && (
          <div
            className={cn(
              "p-3.5 rounded-xl border text-xs flex items-start gap-2.5 leading-relaxed",
              fbNotice.type === "success"
                ? "bg-emerald-950/40 border-emerald-800 text-emerald-300"
                : "bg-rose-950/40 border-rose-800 text-rose-300"
            )}
          >
            {fbNotice.type === "success" ? (
              <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{fbNotice.text}</span>
          </div>
        )}

        {/* Form dán System User Token / Access Token để quét toàn bộ BM */}
        <form onSubmit={handleDiscoverAccounts} className="space-y-3">
          <label className="block text-xs font-semibold text-slate-300 flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5 text-blue-400" />
            Cách nhanh nhất: Dán Facebook Access Token / System User Token (Không cần cấu hình App OAuth)
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="password"
              value={fbToken}
              onChange={(e) => setFbToken(e.target.value)}
              placeholder="Dán mã Token (EAABwzLixnjYBO...) có quyền ads_read & ads_management"
              className="flex-1 px-3.5 py-2.5 bg-[#0f172a]/80 border border-slate-700 rounded-xl text-xs font-mono text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              disabled={discovering || !fbToken.trim()}
              className="flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-colors shrink-0 cursor-pointer"
            >
              {discovering ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              Kiểm tra & Quét tài khoản Ads
            </button>
          </div>
        </form>

        {/* Kết quả quét danh sách Ad Accounts */}
        {discoveredAccounts.length > 0 && (
          <div className="p-4 bg-[#0f172a]/70 border border-blue-900/50 rounded-xl space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <p className="text-xs font-bold text-white">
                Tài khoản quảng cáo tìm thấy từ Facebook ({fbUser?.name}) — chọn tài khoản muốn kết nối:
              </p>
              <button
                type="button"
                onClick={handleImportSelected}
                disabled={importing || selectedIds.size === 0}
                className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                {importing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5" />
                )}
                Kết nối & Đồng bộ {selectedIds.size} tài khoản ngay
              </button>
            </div>

            <div className="divide-y divide-slate-800/80 max-h-60 overflow-y-auto">
              {discoveredAccounts.map((acc) => {
                const checked = selectedIds.has(acc.fbAccountId);
                return (
                  <label
                    key={acc.fbAccountId}
                    className="flex items-center justify-between gap-3 py-2.5 px-2 hover:bg-slate-800/30 rounded-lg cursor-pointer text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelectAccount(acc.fbAccountId)}
                        className="rounded border-slate-600 bg-slate-900 text-blue-600"
                      />
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-200 truncate">{acc.name}</p>
                        <p className="text-[10px] text-slate-400 font-mono">
                          {acc.fbAccountId} · {acc.currency}
                        </p>
                      </div>
                    </div>
                    <span
                      className={cn(
                        "px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0",
                        acc.status === "ACTIVE"
                          ? "bg-emerald-950/60 text-emerald-400 border border-emerald-900"
                          : "bg-slate-800 text-slate-400"
                      )}
                    >
                      {acc.status === "ACTIVE" ? "Hoạt động" : "Tạm dừng"}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {/* Danh sách tài khoản BM đã kết nối API thật */}
        {realApiAccounts.length > 0 && (
          <div className="pt-3 border-t border-slate-800 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <p className="text-xs font-semibold text-slate-300">
                Tài khoản BM đã kết nối Facebook API ({realApiAccounts.length}):
              </p>
              <button
                type="button"
                onClick={handleSyncAllChunked}
                disabled={syncingAll}
                className="flex items-center gap-1.5 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                {syncingAll ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                Đồng bộ nhanh tất cả BM
              </button>
            </div>

            {syncingAll && syncAllProgress && (
              <div className="p-3 bg-blue-950/40 border border-blue-900/60 rounded-xl space-y-1.5">
                <div className="flex justify-between text-[11px] text-blue-300 font-semibold">
                  <span>
                    Đang đồng bộ {syncAllProgress.done} / {syncAllProgress.total} tài khoản (
                    {syncAllProgress.campaigns} chiến dịch)...
                  </span>
                  <span>
                    {Math.round((syncAllProgress.done / Math.max(syncAllProgress.total, 1)) * 100)}%
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-500 transition-all duration-300"
                    style={{
                      width: `${Math.round(
                        (syncAllProgress.done / Math.max(syncAllProgress.total, 1)) * 100
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-72 overflow-y-auto pr-1">
              {realApiAccounts.map((acc) => (
                <div
                  key={acc.id}
                  className="flex items-center justify-between gap-3 p-3 bg-[#0f172a]/60 border border-slate-800 rounded-xl text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-slate-200 truncate">{acc.name}</p>
                    <p className="text-[10px] text-slate-400 font-mono truncate">
                      {acc.fbAccountId} · {acc.currency}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSyncSingleAccount(acc.id, acc.name)}
                    disabled={syncingAccountId === acc.id}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-950/50 hover:bg-blue-900/50 border border-blue-800/60 text-blue-300 rounded-lg text-[11px] font-semibold shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {syncingAccountId === acc.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    Đồng bộ ngay
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Hướng dẫn ngắn lấy System User Token */}
        <div className="p-3.5 bg-slate-900/70 border border-slate-800 rounded-xl text-[11px] text-slate-400 space-y-1.5 leading-relaxed">
          <p className="font-semibold text-slate-200 flex items-center gap-1.5">
            <ExternalLink className="w-3.5 h-3.5 text-blue-400" />
            Hướng dẫn 3 bước để chạy tự động 100% với Facebook Ads thật:
          </p>
          <p>
            1. Vào <strong>Meta Business Settings → Users → System Users</strong> → tạo System User (quyền Admin) → gán tài khoản quảng cáo cần chạy → bấm <strong>Generate Token</strong> chọn quyền <code className="text-blue-300">ads_read</code> và <code className="text-blue-300">ads_management</code>.
          </p>
          <p>
            2. Dán Token vừa tạo vào ô phía trên và bấm <strong>Kiểm tra &amp; Quét tài khoản Ads</strong> → chọn BM và đồng bộ chiến dịch thật về hệ thống.
          </p>
          <p>
            3. Khi sẵn sàng cho quy tắc tự động bật/tắt &amp; tăng ngân sách thật trên Facebook, thêm <code className="text-emerald-300">FACEBOOK_MODE=live</code> vào file <code className="text-slate-200">.env.local</code> rồi khởi động lại server.
          </p>
        </div>
      </div>

      {/* ── PHẦN 1.5: GIÁM SÁT CPA CAO & ĐỐT TIỀN MỖI 30 PHÚT -> GỬI GMAIL ── */}
      <div className="bg-[#1e293b]/50 backdrop-blur-md rounded-2xl border border-amber-900/40 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <BellRing className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-sm text-white">
                Giám sát CPA cao &amp; Chi tiêu chưa có BĐTT (Mỗi 30 phút → Gmail)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Tự động quét toàn bộ chiến dịch có chi tiêu hôm nay và gửi email cảnh báo
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px] font-semibold">
            <span
              className={cn(
                "px-2.5 py-1 rounded-full border",
                monitorConfig.hasGmailSmtp || monitorConfig.hasResendKey
                  ? "bg-emerald-950/50 border-emerald-800 text-emerald-400"
                  : "bg-amber-950/50 border-amber-800 text-amber-400"
              )}
            >
              {monitorConfig.hasGmailSmtp
                ? "Gmail SMTP: Sẵn sàng (gửi mọi email)"
                : monitorConfig.hasResendKey
                ? "Resend: Sẵn sàng"
                : "Chưa cấu hình gửi Email"}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-3.5 bg-[#0f172a]/70 border border-slate-800 rounded-xl space-y-1.5">
            <label className="text-slate-400 font-semibold block">
              Ngưỡng 1: CPA quá cao (VNĐ / lượt BĐTT)
            </label>
            <input
              type="number"
              value={highCpaInput}
              onChange={(e) => setHighCpaInput(e.target.value)}
              className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm font-bold text-amber-400 focus:outline-none focus:border-blue-500"
            />
            <p className="text-[10px] text-slate-500">
              Mặc định: {monitorConfig.highCpaVnd.toLocaleString("vi-VN")} đ/lượt BĐTT (biến `ALERT_HIGH_CPA_VND`)
            </p>
          </div>

          <div className="p-3.5 bg-[#0f172a]/70 border border-slate-800 rounded-xl space-y-1.5">
            <label className="text-slate-400 font-semibold block">
              Ngưỡng 2: Chi tiêu quá cao mà 0 lượt BĐTT (VNĐ)
            </label>
            <input
              type="number"
              value={noBuySpendInput}
              onChange={(e) => setNoBuySpendInput(e.target.value)}
              className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm font-bold text-rose-400 focus:outline-none focus:border-blue-500"
            />
            <p className="text-[10px] text-slate-500">
              Mặc định: {monitorConfig.noPurchaseSpendVnd.toLocaleString("vi-VN")} đ &amp; 0 lượt BĐTT (`ALERT_NO_PURCHASE_SPEND_VND`)
            </p>
          </div>
        </div>

        {/* Danh sách Email nhận cảnh báo */}
        <div className="p-4 bg-[#0f172a]/70 border border-slate-800 rounded-xl space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <p className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-blue-400" />
              Danh sách Email nhận thông báo ({1 + recipients.filter((r) => r.enabled).length} đang bật)
            </p>
            <span className="text-[10px] text-slate-400">
              Email chính: <strong className="text-slate-200">{monitorConfig.alertEmailTo}</strong>
            </span>
          </div>

          <form onSubmit={handleAddRecipient} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={newRecipientName}
              onChange={(e) => setNewRecipientName(e.target.value)}
              placeholder="Tên người nhận (tùy chọn)"
              className="sm:w-44 px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500"
            />
            <input
              type="email"
              required
              value={newRecipientEmail}
              onChange={(e) => setNewRecipientEmail(e.target.value)}
              placeholder="nhansu@gmail.com"
              className="flex-1 px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              disabled={addingRecipient || !newRecipientEmail.trim()}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold shrink-0 cursor-pointer"
            >
              {addingRecipient ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              Thêm Email
            </button>
          </form>

          {recipientError && (
            <p className="text-[11px] text-rose-400">{recipientError}</p>
          )}

          {recipients.length > 0 && (
            <div className="divide-y divide-slate-800/80 border border-slate-800/80 rounded-lg overflow-hidden">
              {recipients.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-900/40 text-xs"
                >
                  <div className="min-w-0">
                    <span className={cn("font-semibold", r.enabled ? "text-slate-200" : "text-slate-500 line-through")}>
                      {r.email}
                    </span>
                    {r.name && (
                      <span className="text-[10px] text-slate-400 ml-2">({r.name})</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleRecipient(r.id, r.enabled)}
                      className={cn(
                        "px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer",
                        r.enabled
                          ? "bg-emerald-950/60 border-emerald-800 text-emerald-400"
                          : "bg-slate-800 border-slate-700 text-slate-400"
                      )}
                    >
                      {r.enabled ? "Đang bật" : "Đã tắt"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteRecipient(r.id)}
                      className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                      title="Xóa email này"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {!monitorConfig.hasGmailSmtp && monitorConfig.isSandboxSender && recipients.length > 0 && (
            <p className="text-[10px] text-amber-400/90 leading-relaxed">
              💡 Để gửi đồng thời tới mọi Gmail nhân sự khác (không cần mua tên miền), hãy tạo 1 <strong>Mật khẩu ứng dụng Google (App Password)</strong> rồi thêm biến <code className="text-amber-300">GMAIL_APP_PASSWORD</code> vào Vercel Environment Variables và Redeploy.
            </p>
          )}
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            disabled={runningMonitor}
            onClick={() => handleRunCpaMonitor(false)}
            className="flex items-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer"
          >
            {runningMonitor ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Mail className="w-3.5 h-3.5" />
            )}
            Quét nhanh &amp; Gửi thử Gmail ngay
          </button>

          <button
            type="button"
            disabled={runningMonitor}
            onClick={() => handleRunCpaMonitor(true)}
            className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-50 text-slate-200 rounded-xl text-xs font-semibold cursor-pointer"
          >
            {runningMonitor ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            Đồng bộ FB + Quét &amp; Gửi Gmail
          </button>
        </div>

        {monitorResult && (
          <div
            className={cn(
              "p-3.5 rounded-xl border text-xs space-y-2",
              monitorResult.type === "success"
                ? "bg-emerald-950/30 border-emerald-800 text-emerald-300"
                : "bg-rose-950/40 border-rose-800 text-rose-300"
            )}
          >
            <p className="font-semibold">{monitorResult.text}</p>
            {monitorResult.violations && monitorResult.violations.length > 0 && (
              <ul className="space-y-1 text-[11px] text-slate-200 list-disc pl-4">
                {monitorResult.violations.slice(0, 10).map((v, idx) => (
                  <li key={idx}>
                    <strong>{v.campaignName}</strong> ({v.adAccountName}) — {v.reasonLabel} · Chi tiêu:{" "}
                    {Math.round(v.spend).toLocaleString("vi-VN")} đ · Đơn: {v.conversions}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* ── PHẦN 2: THỐNG KÊ DB & SIMULATOR ── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-2 space-y-6">
          <div className="bg-[#1e293b]/50 backdrop-blur-md rounded-2xl border border-slate-800 p-6">
            <div className="flex items-center gap-3 mb-6">
              <Database className="w-5 h-5 text-blue-400" />
              <div>
                <h2 className="font-semibold text-sm">Trạng thái Cơ sở dữ liệu</h2>
                <p className="text-xs text-slate-400">Số lượng bản ghi hiện có trong hệ thống</p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <div className="bg-[#0f172a]/40 border border-slate-800/80 rounded-xl p-4">
                <p className="text-xs text-slate-400">Tài khoản quảng cáo</p>
                <p className="text-2xl font-bold text-blue-400 mt-1">{stats.adAccountsCount}</p>
              </div>
              <div className="bg-[#0f172a]/40 border border-slate-800/80 rounded-xl p-4">
                <p className="text-xs text-slate-400">Chiến dịch Ads</p>
                <p className="text-2xl font-bold text-indigo-400 mt-1">{stats.campaignsCount}</p>
              </div>
              <div className="bg-[#0f172a]/40 border border-slate-800/80 rounded-xl p-4">
                <p className="text-xs text-slate-400">Quy tắc tự động</p>
                <p className="text-2xl font-bold text-emerald-400 mt-1">{stats.rulesCount}</p>
              </div>
              <div className="bg-[#0f172a]/40 border border-slate-800/80 rounded-xl p-4">
                <p className="text-xs text-slate-400">Lịch trình chạy</p>
                <p className="text-2xl font-bold text-amber-400 mt-1">{stats.schedulesCount}</p>
              </div>
              <div className="bg-[#0f172a]/40 border border-slate-800/80 rounded-xl p-4">
                <p className="text-xs text-slate-400">Cảnh báo hệ thống</p>
                <p className="text-2xl font-bold text-rose-400 mt-1">{stats.alertsCount}</p>
              </div>
              <div className="bg-[#0f172a]/40 border border-slate-800/80 rounded-xl p-4">
                <p className="text-xs text-slate-400">Nhật ký hoạt động</p>
                <p className="text-2xl font-bold text-teal-400 mt-1">{stats.logsCount}</p>
              </div>
            </div>

            {isAdmin && (
              <div className="mt-8 pt-6 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-200">Khởi tạo lại dữ liệu mẫu</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Xóa sạch dữ liệu hiện tại và reset về bộ dữ liệu mẫu để chạy demo giả lập.
                  </p>
                </div>
                <button
                  onClick={handleSeed}
                  disabled={seeding || seedDone}
                  className="flex items-center gap-2 px-4 py-2.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-60 text-white rounded-xl text-sm font-medium transition-colors shrink-0 cursor-pointer"
                >
                  {seeding ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : seedDone ? (
                    <CheckCircle className="w-4 h-4" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )}
                  {seedDone ? "Đã khởi tạo!" : "Reset dữ liệu mẫu"}
                </button>
              </div>
            )}

            {message && (
              <div className="mt-4 p-3 bg-blue-950/30 border border-blue-900/50 rounded-xl text-xs text-blue-400 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{message}</span>
              </div>
            )}
          </div>
        </div>

        {/* Right column - Mode Info */}
        <div className="space-y-6">
          <div className="bg-[#1e293b]/50 backdrop-blur-md rounded-2xl border border-slate-800 p-6">
            <h3 className="font-semibold text-sm text-slate-200 mb-4 flex items-center gap-2">
              <span
                className={cn(
                  "w-2 h-2 rounded-full animate-ping",
                  fbConfig.isLiveMode ? "bg-emerald-500" : "bg-blue-500"
                )}
              />
              Thông tin chế độ vận hành
            </h3>
            <div className="space-y-4 text-xs text-slate-300">
              <p className="leading-relaxed">
                Hệ thống hiện đang ở chế độ{" "}
                <strong className={fbConfig.isLiveMode ? "text-emerald-400" : "text-blue-400"}>
                  {fbConfig.isLiveMode ? "Live Facebook API" : "Giả lập (Simulator)"}
                </strong>
                .
              </p>
              <div className="space-y-2.5 pt-2 border-t border-slate-800/80">
                <div className="flex justify-between">
                  <span className="text-slate-400">BM đã gắn Token:</span>
                  <span className="font-semibold text-emerald-400">{realApiAccounts.length} tài khoản</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Facebook OAuth App:</span>
                  <span className="font-semibold text-blue-400">
                    {fbConfig.hasOAuthApp ? "Đã cấu hình" : "Chưa khai báo"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Bảo mật Token:</span>
                  <span className="font-semibold text-indigo-400">AES-256-GCM</span>
                </div>
              </div>
              <div className="p-3 bg-amber-950/20 border border-amber-900/30 rounded-xl text-[11px] text-amber-400/85 mt-2">
                💡 Dù đang ở chế độ <strong>Simulator</strong>, bạn vẫn có thể dán Token phía trên và bấm{" "}
                <strong>Đồng bộ ngay</strong> để kéo thử dữ liệu chiến dịch thật từ Facebook về xem trước!
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
