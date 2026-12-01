"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { CheckCircle, Loader2 } from "lucide-react";

interface AcceptInviteClientProps {
  token: string;
  email: string;
  role: string;
}

export default function AcceptInviteClient({ token, email, role }: AcceptInviteClientProps) {
  const [accepting, setAccepting] = useState(false);
  const [done, setDone] = useState(false);

  async function accept() {
    setAccepting(true);
    try {
      const res = await fetch("/api/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (res.ok) {
        setDone(true);
        setTimeout(() => signIn("google", { callbackUrl: "/dashboard" }), 1500);
      }
    } finally {
      setAccepting(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900">
      <div className="bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-8 text-center max-w-md w-full mx-4 shadow-2xl">
        <div className="w-14 h-14 bg-blue-500/20 rounded-xl flex items-center justify-center mx-auto mb-4">
          <span className="text-3xl">✉️</span>
        </div>
        <h1 className="text-2xl font-bold text-white mb-2">Lời mời tham gia</h1>
        <p className="text-blue-200/80 text-sm mb-1">
          Bạn được mời tham gia <strong className="text-white">Marketing Admin</strong>
        </p>
        <p className="text-blue-200/60 text-xs mb-6">
          Email: <span className="text-white font-medium">{email}</span>{" "}
          · Vai trò: <span className="text-white font-medium">{role}</span>
        </p>

        {done ? (
          <div className="flex items-center justify-center gap-2 text-green-300 font-medium">
            <CheckCircle className="w-5 h-5" />
            Đang chuyển đến đăng nhập...
          </div>
        ) : (
          <button
            onClick={accept}
            disabled={accepting}
            className="w-full flex items-center justify-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-semibold transition-colors disabled:opacity-60"
          >
            {accepting ? <Loader2 className="w-5 h-5 animate-spin" /> : null}
            Chấp nhận & Đăng nhập bằng Google
          </button>
        )}
      </div>
    </div>
  );
}
