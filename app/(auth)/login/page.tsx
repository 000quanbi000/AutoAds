"use client";

import { signIn } from "next-auth/react";
import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";

function LoginFormContent() {
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") || "/dashboard";
  const urlError = searchParams.get("error");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [requires2fa, setRequires2fa] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (urlError === "CredentialsSignin") {
      setErrorMsg("Email hoặc mật khẩu không đúng. Chỉ tài khoản được cấp phép mới có thể đăng nhập.");
    } else if (urlError) {
      setErrorMsg("Đăng nhập không thành công. Vui lòng kiểm tra lại thông tin.");
    }
  }, [urlError]);

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMsg(null);

    try {
      // Bước 1: Kiểm tra mật khẩu, trạng thái khóa brute-force & xem có bật 2FA không
      if (!requires2fa) {
        const checkRes = await fetch("/api/auth/login-check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: email.trim(), password }),
        });
        const checkData = await checkRes.json().catch(() => ({}));

        if (!checkRes.ok || !checkData.ok) {
          setErrorMsg(checkData.error || "Email hoặc mật khẩu không đúng. Vui lòng thử lại.");
          setIsLoading(false);
          return;
        }

        if (checkData.requiresTwoFactor) {
          setRequires2fa(true);
          setTotpCode("");
          setIsLoading(false);
          return;
        }
      }

      // Bước 2: Đăng nhập chính thức (kèm mã 2FA nếu tài khoản có bật)
      const res = await signIn("credentials", {
        email: email.trim(),
        password,
        totp: requires2fa ? totpCode.trim() : "",
        redirect: false,
      });

      if (res?.error) {
        setErrorMsg(
          requires2fa
            ? "Mã xác thực 6 số Google Authenticator không đúng hoặc đã hết hạn."
            : "Email hoặc mật khẩu không đúng. Vui lòng thử lại."
        );
        setIsLoading(false);
        return;
      }

      window.location.href = callbackUrl;
    } catch {
      setErrorMsg("Không thể kết nối tới máy chủ xác thực.");
      setIsLoading(false);
    }
  };

  return (
    <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-8 shadow-2xl">
      {/* Logo + Title */}
      <div className="text-center mb-6">
        <div className="inline-flex items-center justify-center w-16 h-16 bg-gradient-to-br from-blue-500 to-violet-600 rounded-2xl mb-4 shadow-lg shadow-blue-500/30">
          <svg className="w-8 h-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
            />
          </svg>
        </div>
        <h1 className="text-2xl font-bold text-white mb-1">AutoAds Facebook</h1>
        <p className="text-slate-400 text-sm">
          {requires2fa
            ? "Xác thực bảo mật 2 lớp (Google Authenticator)"
            : "Hệ thống quản lý & báo cáo quảng cáo nội bộ"}
        </p>
      </div>

      {/* Features */}
      {!requires2fa && (
        <div className="grid grid-cols-3 gap-3 mb-6">
          {[
            { icon: "📊", label: "Dashboard" },
            { icon: "⚙️", label: "Quy tắc Ads" },
            { icon: "📑", label: "Báo cáo" },
          ].map((item) => (
            <div
              key={item.label}
              className="flex flex-col items-center gap-1 p-2.5 bg-white/5 rounded-xl border border-white/10"
            >
              <span className="text-lg">{item.icon}</span>
              <span className="text-xs text-slate-400">{item.label}</span>
            </div>
          ))}
        </div>
      )}

      {errorMsg && (
        <div className="mb-4 p-3 rounded-xl bg-rose-950/60 border border-rose-800 text-rose-200 text-xs leading-relaxed">
          ⚠️ {errorMsg}
        </div>
      )}

      <form onSubmit={handleCredentialsSubmit} className="space-y-4">
        {!requires2fa ? (
          <>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Email</label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Nhập email quản trị..."
                className="w-full px-3.5 py-2.5 bg-slate-900/80 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Mật khẩu</label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Nhập mật khẩu..."
                className="w-full px-3.5 py-2.5 bg-slate-900/80 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <div className="rounded-xl border border-emerald-800/60 bg-emerald-950/40 p-3 text-xs text-emerald-200">
              🔐 Mở ứng dụng <strong>Google Authenticator</strong> trên điện thoại và nhập mã 6 chữ số cho tài khoản <strong>{email}</strong>.
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Mã xác thực 6 chữ số (2FA)
              </label>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                autoFocus
                autoComplete="one-time-code"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="000000"
                className="w-full px-4 py-3 text-center tracking-[0.4em] text-xl font-bold bg-slate-900/90 border border-slate-700 rounded-xl text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setRequires2fa(false);
                setTotpCode("");
                setErrorMsg(null);
              }}
              className="text-xs text-slate-400 hover:text-slate-200 underline"
            >
              ← Quay lại nhập tài khoản khác
            </button>
          </div>
        )}

        <button
          id="login-submit-btn"
          type="submit"
          disabled={isLoading || (requires2fa && totpCode.length !== 6)}
          className="w-full flex items-center justify-center gap-2.5 px-4 py-3 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl transition-all duration-200 shadow-lg shadow-blue-600/25 disabled:opacity-70 cursor-pointer"
        >
          {isLoading ? (
            <svg className="w-5 h-5 animate-spin text-white" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
          ) : null}
          <span>
            {isLoading
              ? "Đang xác thực..."
              : requires2fa
              ? "Xác nhận mã 2FA & Đăng nhập"
              : "Đăng nhập"}
          </span>
        </button>
      </form>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="min-h-screen flex items-center justify-center relative overflow-hidden bg-slate-950">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -right-40 w-96 h-96 bg-blue-500/20 rounded-full blur-3xl" />
        <div className="absolute -bottom-40 -left-40 w-96 h-96 bg-violet-500/20 rounded-full blur-3xl" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-indigo-500/10 rounded-full blur-3xl" />
      </div>

      <div
        className="absolute inset-0 opacity-[0.03]"
        style={{
          backgroundImage: `linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px),
            linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)`,
          backgroundSize: "50px 50px",
        }}
      />

      <div className="relative z-10 w-full max-w-md mx-auto px-4">
        <Suspense fallback={<div className="text-slate-400 text-center text-sm">Đang tải...</div>}>
          <LoginFormContent />
        </Suspense>
      </div>
    </div>
  );
}
