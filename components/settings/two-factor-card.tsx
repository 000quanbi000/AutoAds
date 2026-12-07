"use client";

import { useState, useEffect } from "react";
import {
  ShieldCheck,
  Smartphone,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  Lock,
  Unlock,
} from "lucide-react";
import { cn } from "@/lib/utils";

export default function TwoFactorCard() {
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [email, setEmail] = useState("");

  // Setup flow states
  const [setupData, setSetupData] = useState<{
    secret: string;
    qrDataUrl: string;
  } | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [disableMode, setDisableMode] = useState(false);
  const [disableCode, setDisableCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    fetchStatus();
  }, []);

  async function fetchStatus() {
    setLoading(true);
    try {
      const res = await fetch("/api/auth/2fa");
      if (res.ok) {
        const data = await res.json();
        setEnabled(Boolean(data.enabled));
        setEmail(data.email || "");
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }

  async function handleStartSetup() {
    setSubmitting(true);
    setNotice(null);
    try {
      const res = await fetch("/api/auth/2fa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "setup" }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setNotice({ type: "error", text: data.error || "Không thể khởi tạo mã QR 2FA." });
        return;
      }
      setSetupData({ secret: data.secret, qrDataUrl: data.qrDataUrl });
      setVerifyCode("");
    } catch {
      setNotice({ type: "error", text: "Lỗi kết nối khi khởi tạo 2FA." });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEnable2fa(e: React.FormEvent) {
    e.preventDefault();
    if (!setupData) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const res = await fetch("/api/auth/2fa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "enable",
          secret: setupData.secret,
          code: verifyCode.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setNotice({ type: "error", text: data.error || "Mã xác thực 6 số không đúng." });
        return;
      }
      setEnabled(true);
      setSetupData(null);
      setVerifyCode("");
      setNotice({
        type: "success",
        text: "Đã bật xác thực 2 lớp (Google Authenticator) thành công! Từ lần đăng nhập sau sẽ yêu cầu mã 6 số.",
      });
    } catch {
      setNotice({ type: "error", text: "Lỗi kết nối khi kích hoạt 2FA." });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDisable2fa(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setNotice(null);
    try {
      const res = await fetch("/api/auth/2fa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "disable",
          code: disableCode.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setNotice({ type: "error", text: data.error || "Mã xác thực 6 số không đúng." });
        return;
      }
      setEnabled(false);
      setDisableMode(false);
      setDisableCode("");
      setNotice({ type: "success", text: "Đã tắt xác thực 2 lớp (2FA) cho tài khoản này." });
    } catch {
      setNotice({ type: "error", text: "Lỗi kết nối khi tắt 2FA." });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopySecret() {
    if (!setupData?.secret) return;
    try {
      await navigator.clipboard.writeText(setupData.secret);
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 2000);
    } catch {
      // ignore
    }
  }

  return (
    <div className="bg-[#1e293b]/50 backdrop-blur-md rounded-2xl border border-emerald-900/50 p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-600/90 flex items-center justify-center text-white shadow-lg shadow-emerald-900/40">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-bold text-sm text-white">
              Bảo mật tài khoản — Xác thực 2 lớp (Google Authenticator 2FA)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Yêu cầu mã 6 chữ số từ điện thoại khi đăng nhập ({email || "tài khoản hiện tại"}). Khóa tạm 15 phút nếu nhập sai mật khẩu quá 5 lần.
            </p>
          </div>
        </div>

        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold shrink-0",
            enabled
              ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
              : "bg-slate-800 text-slate-400 border border-slate-700"
          )}
        >
          {enabled ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
          {loading ? "Đang kiểm tra..." : enabled ? "Đang bật 2FA" : "Chưa bật 2FA"}
        </span>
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

      {!loading && !enabled && !setupData && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/50 p-4">
          <div className="flex items-start gap-3">
            <Smartphone className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-300 leading-relaxed">
              <p className="font-semibold text-white">Nên bật cho tài khoản Admin đang giữ Token Facebook Ads</p>
              <p className="mt-0.5 text-slate-400">
                Chỉ mất 30 giây quét mã QR bằng ứng dụng <strong>Google Authenticator</strong> (iOS / Android). Bí mật 2FA được mã hóa AES-256-GCM trong Database.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleStartSetup}
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-emerald-900/30 transition hover:bg-emerald-500 disabled:opacity-60 shrink-0"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
            Bật xác thực 2 lớp (2FA)
          </button>
        </div>
      )}

      {/* Bước quét mã QR & xác nhận 6 số */}
      {setupData && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 rounded-xl border border-emerald-800/50 bg-slate-950/70 p-5">
          <div className="md:col-span-5 flex flex-col items-center justify-center gap-3">
            <div className="rounded-2xl bg-white p-3 shadow-lg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={setupData.qrDataUrl} alt="QR Code 2FA" className="w-44 h-44" />
            </div>
            <button
              type="button"
              onClick={handleCopySecret}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-[11px] font-mono text-slate-300 hover:bg-slate-800"
            >
              {copiedSecret ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedSecret ? "Đã copy mã dự phòng!" : setupData.secret}
            </button>
          </div>

          <form onSubmit={handleEnable2fa} className="md:col-span-7 flex flex-col justify-center space-y-4">
            <ol className="list-decimal pl-5 space-y-1.5 text-xs text-slate-300">
              <li>Mở ứng dụng <strong className="text-white">Google Authenticator</strong> trên điện thoại → bấm dấu <strong className="text-white">+</strong> → chọn <strong className="text-white">Quét mã QR</strong>.</li>
              <li>Quét mã QR bên trái (hoặc nhập thủ công mã bí mật bên dưới QR).</li>
              <li>Nhập <strong className="text-white">6 chữ số</strong> đang hiện trên điện thoại vào ô dưới để kích hoạt:</li>
            </ol>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="Nhập 6 số..."
                className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-center tracking-[0.35em] text-base font-bold text-white focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={submitting || verifyCode.length !== 6}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                Xác nhận &amp; Bật 2FA
              </button>
              <button
                type="button"
                onClick={() => setSetupData(null)}
                className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
              >
                Hủy
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Khi đã bật 2FA -> cho phép tắt bằng mã 6 số */}
      {!loading && enabled && (
        <div className="rounded-xl border border-emerald-800/40 bg-emerald-950/20 p-4">
          {!disableMode ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-emerald-200">
                ✅ Tài khoản của bạn đang được bảo vệ bởi <strong>Google Authenticator (2FA)</strong>.
              </p>
              <button
                type="button"
                onClick={() => {
                  setDisableMode(true);
                  setDisableCode("");
                  setNotice(null);
                }}
                className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 shrink-0"
              >
                Tắt xác thực 2 lớp
              </button>
            </div>
          ) : (
            <form onSubmit={handleDisable2fa} className="flex flex-col sm:flex-row items-center gap-2.5">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={disableCode}
                onChange={(e) => setDisableCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="Nhập mã 6 số hiện tại để tắt..."
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-rose-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={submitting || disableCode.length !== 6}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50"
              >
                {submitting ? "Đang xử lý..." : "Xác nhận tắt 2FA"}
              </button>
              <button
                type="button"
                onClick={() => setDisableMode(false)}
                className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
              >
                Hủy
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
