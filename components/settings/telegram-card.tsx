"use client";

import { useState, useEffect } from "react";
import {
  Send,
  Save,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  MessageSquare,
} from "lucide-react";
import { cn } from "@/lib/utils";

export default function TelegramCard() {
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(true);
  const [hasToken, setHasToken] = useState(false);
  const [botToken, setBotToken] = useState("");
  const [chatId, setChatId] = useState("");
  const [notifyCpa, setNotifyCpa] = useState(true);
  const [notifyHourly, setNotifyHourly] = useState(true);
  const [notifyHealth, setNotifyHealth] = useState(true);

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const res = await fetch("/api/telegram");
        if (res.ok) {
          const d = await res.json();
          setEnabled(d.enabled !== false);
          setHasToken(Boolean(d.hasToken));
          setChatId(d.chatId || "");
          setNotifyCpa(d.notifyCpa !== false);
          setNotifyHourly(d.notifyHourly !== false);
          setNotifyHealth(d.notifyHealth !== false);
        }
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save",
          enabled,
          botToken,
          chatId,
          notifyCpa,
          notifyHourly,
          notifyHealth,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "error", text: data.error || "Lưu cấu hình Telegram thất bại." });
        return;
      }
      setHasToken(true);
      setBotToken("");
      setNotice({ type: "success", text: data.message || "Đã lưu cấu hình Telegram!" });
    } catch {
      setNotice({ type: "error", text: "Lỗi kết nối khi lưu Telegram." });
    } finally {
      setSaving(false);
    }
  }

  async function handleTest() {
    setTesting(true);
    setNotice(null);
    try {
      const res = await fetch("/api/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "test",
          botToken,
          chatId,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setNotice({ type: "error", text: data.error || "Gửi thử Telegram thất bại." });
        return;
      }
      setNotice({ type: "success", text: data.message || "Đã gửi tin nhắn thử tới Telegram!" });
    } catch {
      setNotice({ type: "error", text: "Lỗi kết nối khi gửi thử Telegram." });
    } finally {
      setTesting(false);
    }
  }

  const inputClass =
    "w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none";

  return (
    <div className="bg-[#1e293b]/50 backdrop-blur-md rounded-2xl border border-sky-900/50 p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-600 flex items-center justify-center text-white shadow-lg shadow-sky-900/40">
            <MessageSquare className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-bold text-sm text-white">
              Cảnh báo &amp; Báo cáo nhanh qua Telegram Bot
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Bắn thẳng vào nhóm Telegram công ty: Cảnh báo CPA 30p, Chốt khung giờ 17h/24h &amp; Lỗi TKQC / Mỏi bài.
            </p>
          </div>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-1.5 text-xs font-semibold text-slate-200">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="h-4 w-4 rounded border-slate-600 bg-slate-950 text-sky-500"
          />
          Bật gửi Telegram
        </label>
      </div>

      {notice && (
        <div
          className={cn(
            "p-3.5 rounded-xl border text-xs flex items-start gap-2.5 leading-relaxed",
            notice.type === "success"
              ? "bg-emerald-950/40 border-emerald-800 text-emerald-300"
              : "bg-rose-950/40 border-rose-800 text-rose-300"
          )}
        >
          {notice.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {loading ? (
        <div className="py-6 text-center text-xs text-slate-400">
          <Loader2 className="inline w-4 h-4 animate-spin mr-2" />
          Đang tải cấu hình Telegram...
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3.5 text-xs text-slate-300 space-y-1">
            <p className="font-semibold text-sky-300">Cách lấy Bot Token &amp; Chat ID trong 1 phút:</p>
            <ol className="list-decimal pl-5 space-y-0.5 text-slate-400">
              <li>Nhắn <strong className="text-slate-200">@BotFather</strong> trên Telegram → gõ <code>/newbot</code> → nhận <strong className="text-slate-200">Bot Token</strong>.</li>
              <li>Thêm Bot vừa tạo vào nhóm Telegram công ty (hoặc nhắn trực tiếp với Bot).</li>
              <li>Nhắn <strong className="text-slate-200">@userinfobot</strong> (cá nhân) hoặc thêm <strong className="text-slate-200">@RawDataBot</strong> vào nhóm để lấy <strong className="text-slate-200">Chat ID</strong> (nhóm thường có dấu <code>-</code> phía trước, VD: <code>-1001234567890</code>).</li>
            </ol>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Telegram Bot Token {hasToken && <span className="text-emerald-400">(Đã lưu &amp; mã hóa)</span>}
              </label>
              <input
                type="password"
                value={botToken}
                onChange={(e) => setBotToken(e.target.value)}
                placeholder={hasToken ? "Để trống để giữ nguyên Token cũ..." : "VD: 7123456789:AAH..."}
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Telegram Chat ID *
              </label>
              <input
                type="text"
                required
                value={chatId}
                onChange={(e) => setChatId(e.target.value)}
                placeholder="VD: -1001234567890 hoặc 512345678"
                className={inputClass}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 pt-1 text-xs text-slate-300">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={notifyCpa}
                onChange={(e) => setNotifyCpa(e.target.checked)}
                className="h-4 w-4 rounded border-slate-600 bg-slate-950 text-sky-500"
              />
              Cảnh báo CPA cao / 0 BĐTT (mỗi 30p)
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={notifyHourly}
                onChange={(e) => setNotifyHourly(e.target.checked)}
                className="h-4 w-4 rounded border-slate-600 bg-slate-950 text-sky-500"
              />
              Tóm tắt chốt khung giờ 17h &amp; 24h
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={notifyHealth}
                onChange={(e) => setNotifyHealth(e.target.checked)}
                className="h-4 w-4 rounded border-slate-600 bg-slate-950 text-sky-500"
              />
              Cảnh báo mỏi bài (Frequency) &amp; lỗi TKQC
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-sky-900/30 transition hover:bg-sky-500 disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Lưu cấu hình Telegram
            </button>

            <button
              type="button"
              onClick={handleTest}
              disabled={testing}
              className="inline-flex items-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 py-2.5 text-xs font-bold text-sky-300 transition hover:bg-sky-500/20 disabled:opacity-60"
            >
              {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Gửi tin nhắn test ngay
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
