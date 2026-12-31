"use client";

import { useState, useEffect, useCallback } from "react";
import {
  MessageSquare,
  Plus,
  RefreshCw,
  Trash2,
  Loader2,
  CheckCircle2,
  AlertCircle,
  PhoneCall,
  Code2,
} from "lucide-react";

interface PancakePageItem {
  id: string;
  pageId: string;
  pageName: string;
  enabled: boolean;
  lastSyncedAt: string | null;
  lastSyncCount: number;
  lastSyncError: string | null;
}

interface ReconcileDetail {
  phone: string;
  matched: boolean;
  adIdSuffix: string;
  campaignName: string;
  staffLabel: string;
  serviceName: string;
  revenue: number;
}

export default function PancakeCard() {
  const [loading, setLoading] = useState(true);
  const [pages, setPages] = useState<PancakePageItem[]>([]);
  const [stats, setStats] = useState({ totalLeads: 0, leadsWithAdId: 0 });

  // Form thêm Fanpage Pancake
  const [pageName, setPageName] = useState("");
  const [pageId, setPageId] = useState("");
  const [pageAccessToken, setPageAccessToken] = useState("");
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Khung đối soát nhanh theo SĐT (Tổng đài / Sale)
  const [phoneText, setPhoneText] = useState("");
  const [reconcileDate, setReconcileDate] = useState(() => {
    const vn = new Date(Date.now() + 7 * 60 * 60 * 1000);
    return vn.toISOString().slice(0, 10);
  });
  const [reconciling, setReconciling] = useState(false);
  const [reconcileDetails, setReconcileDetails] = useState<ReconcileDetail[]>([]);
  const [showWebhookGuide, setShowWebhookGuide] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const res = await fetch("/api/pancake");
      if (res.ok) {
        const d = await res.json();
        setPages(Array.isArray(d.pages) ? d.pages : []);
        if (d.stats) setStats(d.stats);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleAddPage(e: React.FormEvent) {
    e.preventDefault();
    if (!pageId.trim() || !pageAccessToken.trim()) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/pancake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pageId: pageId.trim(),
          pageName: pageName.trim(),
          pageAccessToken: pageAccessToken.trim(),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.success) {
        setNotice({ type: "error", text: d.error || "Kết nối Pancake thất bại." });
      } else {
        setNotice({ type: "success", text: d.message || "Đã lưu Fanpage Pancake!" });
        setPageId("");
        setPageName("");
        setPageAccessToken("");
        await loadData();
      }
    } catch {
      setNotice({ type: "error", text: "Lỗi kết nối máy chủ." });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeletePage(id: string) {
    if (!confirm("Xóa kết nối Fanpage Pancake này?")) return;
    await fetch(`/api/pancake?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await loadData();
  }

  async function handleSyncPancake(configId?: string) {
    setSyncing(true);
    setNotice(null);
    try {
      const res = await fetch("/api/pancake/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ configId, daysBack: 7 }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.success) {
        setNotice({ type: "error", text: d.error || "Đồng bộ Pancake thất bại." });
      } else {
        setNotice({ type: "success", text: d.message || "Đồng bộ Pancake thành công!" });
        await loadData();
      }
    } catch {
      setNotice({ type: "error", text: "Lỗi kết nối khi đồng bộ Pancake." });
    } finally {
      setSyncing(false);
    }
  }

  async function handleReconcilePhones() {
    const lines = phoneText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const rows = lines.map((line) => {
      const parts = line.split(/[,\t|;]+/).map((p) => p.trim());
      const phone = parts[0] || "";
      let actualRevenue = 0;
      let serviceName = "";
      if (parts.length >= 3) {
        serviceName = parts[1];
        actualRevenue = Number(parts[2].replace(/[^\d]/g, "")) || 0;
      } else if (parts.length === 2) {
        actualRevenue = Number(parts[1].replace(/[^\d]/g, "")) || 0;
      }
      return {
        phone,
        reportDate: reconcileDate,
        actualVisits: 1,
        actualRevenue,
        ...(serviceName ? { serviceName } : {}),
      };
    });

    setReconciling(true);
    setReconcileDetails([]);
    setNotice(null);
    try {
      const res = await fetch("/api/pancake/reconcile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "add", rows }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.success) {
        setNotice({ type: "error", text: d.error || "Đối soát SĐT thất bại." });
      } else {
        setReconcileDetails(Array.isArray(d.details) ? d.details : []);
        setNotice({ type: "success", text: d.message || "Đối soát SĐT thành công!" });
      }
    } catch {
      setNotice({ type: "error", text: "Lỗi kết nối khi đối soát SĐT." });
    } finally {
      setReconciling(false);
    }
  }

  return (
    <div className="bg-[#1e293b]/50 backdrop-blur-md rounded-2xl border border-teal-900/50 p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-500/15 border border-teal-500/30 flex items-center justify-center text-teal-400">
            <MessageSquare className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-bold text-sm text-white">
              Kết nối Pancake (pages.fm) &amp; Truy ngược Doanh thu theo SĐT
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Kéo SĐT + <code className="text-teal-300">ad_id</code> từ Pancake → truy ngược Meta API để chia Doanh thu thực vào từng Chiến dịch &amp; Nhân sự
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <span className="px-2.5 py-1 rounded-full border border-teal-800 bg-teal-950/50 text-[11px] font-bold text-teal-300">
            Kho đối soát: {stats.totalLeads.toLocaleString("vi-VN")} SĐT ({stats.leadsWithAdId} có Ad ID)
          </span>
          {pages.length > 0 && (
            <button
              type="button"
              disabled={syncing}
              onClick={() => handleSyncPancake()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer"
            >
              {syncing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              Đồng bộ Pancake (7 ngày)
            </button>
          )}
        </div>
      </div>

      {/* Form thêm Fanpage Pancake */}
      <form onSubmit={handleAddPage} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
        <input
          type="text"
          value={pageName}
          onChange={(e) => setPageName(e.target.value)}
          placeholder="Tên Fanpage (VD: TMV Hà Nội)"
          className="sm:col-span-3 px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 placeholder-slate-500 focus:outline-none focus:border-teal-500"
        />
        <input
          type="text"
          required
          value={pageId}
          onChange={(e) => setPageId(e.target.value)}
          placeholder="Page ID (VD: 1029384756)"
          className="sm:col-span-3 px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 placeholder-slate-500 focus:outline-none focus:border-teal-500"
        />
        <input
          type="password"
          required
          value={pageAccessToken}
          onChange={(e) => setPageAccessToken(e.target.value)}
          placeholder="Pancake Page Access Token (Cài đặt → Công cụ → Public API)"
          className="sm:col-span-4 px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 placeholder-slate-500 focus:outline-none focus:border-teal-500"
        />
        <button
          type="submit"
          disabled={saving || !pageId.trim() || !pageAccessToken.trim()}
          className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white rounded-xl font-bold cursor-pointer"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
          Test &amp; Lưu
        </button>
      </form>

      {/* Danh sách Fanpage đã kết nối */}
      {!loading && pages.length > 0 && (
        <div className="divide-y divide-slate-800 border border-slate-800 rounded-xl overflow-hidden text-xs">
          {pages.map((p) => (
            <div
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-900/50"
            >
              <div>
                <p className="font-bold text-white">
                  {p.pageName}{" "}
                  <span className="text-[11px] font-normal text-slate-400">({p.pageId})</span>
                </p>
                <p className="text-[10px] text-slate-400">
                  {p.lastSyncedAt
                    ? `Đồng bộ gần nhất: ${new Date(p.lastSyncedAt).toLocaleString("vi-VN")} · ${p.lastSyncCount} SĐT`
                    : "Chưa đồng bộ lần nào"}
                  {p.lastSyncError ? ` · Lỗi: ${p.lastSyncError}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => handleSyncPancake(p.id)}
                  className="px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-teal-300 cursor-pointer"
                >
                  Đồng bộ
                </button>
                <button
                  type="button"
                  onClick={() => handleDeletePage(p.id)}
                  className="p-1.5 text-slate-500 hover:text-rose-400 cursor-pointer"
                  title="Xóa Fanpage"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Khung truy ngược Doanh thu từ SĐT (Tổng đài / Sale) */}
      <div className="rounded-xl border border-slate-800 bg-[#0f172a]/70 p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-bold text-slate-200 flex items-center gap-1.5">
            <PhoneCall className="w-3.5 h-3.5 text-amber-400" />
            Truy ngược Doanh thu theo SĐT khách (từ Tổng đài / Sale → Chiến dịch &amp; Nhân sự)
          </p>
          <input
            type="date"
            value={reconcileDate}
            onChange={(e) => setReconcileDate(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-white [color-scheme:dark]"
          />
        </div>

        <textarea
          rows={3}
          value={phoneText}
          onChange={(e) => setPhoneText(e.target.value)}
          placeholder={"Dán mỗi dòng 1 khách chốt đơn (SĐT, Doanh thu VNĐ):\n0912345678, 35000000\n0987654321, Mũi, 42000000"}
          className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-amber-500 focus:outline-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowWebhookGuide((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-300 hover:text-indigo-200 cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5" />
            {showWebhookGuide ? "Ẩn API Webhook cho Tổng đài" : "Xem API Webhook để cắm Tổng đài tự động sau này"}
          </button>

          <button
            type="button"
            disabled={reconciling || !phoneText.trim()}
            onClick={handleReconcilePhones}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer"
          >
            {reconciling ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <PhoneCall className="w-3.5 h-3.5" />
            )}
            Truy ngược Pancake &amp; Chia Doanh thu
          </button>
        </div>

        {showWebhookGuide && (
          <div className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-[11px] text-slate-300 space-y-1.5">
            <p>
              Khi có đầu Tổng đài / CRM, chỉ cần bắn <code className="text-emerald-300">POST /api/pancake/reconcile</code> kèm header{" "}
              <code className="text-amber-300">Authorization: Bearer &lt;CRON_SECRET&gt;</code>:
            </p>
            <pre className="overflow-x-auto text-[10px] text-slate-200">
{`{
  "mode": "add",
  "rows": [
    { "phone": "0912345678", "reportDate": "${reconcileDate}", "actualVisits": 1, "actualRevenue": 35000000 }
  ]
}`}
            </pre>
          </div>
        )}

        {reconcileDetails.length > 0 && (
          <div className="rounded-lg border border-slate-800 bg-slate-950/90 p-3 space-y-1 text-[11px]">
            {reconcileDetails.map((r, i) => (
              <div key={i} className="flex flex-wrap items-center justify-between gap-2">
                <span className={r.matched ? "text-emerald-300" : "text-rose-400"}>
                  {r.matched ? "✅" : "❌"} <strong>{r.phone}</strong> → Đuôi Ad:{" "}
                  <strong>{r.adIdSuffix}</strong> · NV: <strong>{r.staffLabel}</strong> · Camp:{" "}
                  <span className="text-slate-300">{r.campaignName}</span>
                </span>
                <span className="font-bold text-amber-300">
                  {Math.round(r.revenue).toLocaleString("vi-VN")} đ
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {notice && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
            notice.type === "success"
              ? "bg-emerald-950/30 border-emerald-800 text-emerald-300"
              : "bg-rose-950/40 border-rose-800 text-rose-300"
          }`}
        >
          {notice.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}
    </div>
  );
}
