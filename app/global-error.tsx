"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    fetch("/api/telemetry/error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: error?.name || "ClientError",
        message: error?.message || "Unexpected application error",
        stack: error?.stack,
        digest: error?.digest,
        url: typeof window !== "undefined" ? window.location.pathname : "",
      }),
    }).catch(() => {});
  }, [error]);

  return (
    <html lang="vi">
      <body className="min-h-screen bg-[#0b1120] text-slate-100 flex items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full rounded-2xl border border-slate-800 bg-[#131a26] p-6 text-center space-y-4 shadow-2xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xl font-black">
            !
          </div>
          <h2 className="text-base font-bold text-white">Đã xảy ra sự cố tạm thời</h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Hệ thống đã tự động ghi nhận lỗi để kỹ thuật kiểm tra. Bạn hãy bấm nút bên dưới để tải lại trang.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center justify-center rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-500 cursor-pointer"
          >
            Thử tải lại trang
          </button>
        </div>
      </body>
    </html>
  );
}
