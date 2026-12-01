import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import AcceptInviteClient from "@/components/invite/accept-invite-client";

export default async function AcceptInvitePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;

  if (!token) redirect("/login");

  const invitation = await db.invitation.findUnique({ where: { token } });

  if (!invitation) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center max-w-md">
          <p className="text-2xl mb-2">❌</p>
          <h1 className="text-xl font-bold text-slate-800 mb-2">Link không hợp lệ</h1>
          <p className="text-slate-500 text-sm">Lời mời này không tồn tại hoặc đã bị hủy.</p>
        </div>
      </div>
    );
  }

  if (invitation.accepted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center max-w-md">
          <p className="text-2xl mb-2">✅</p>
          <h1 className="text-xl font-bold text-slate-800 mb-2">Đã chấp nhận</h1>
          <p className="text-slate-500 text-sm">Lời mời này đã được sử dụng rồi.</p>
          <a href="/login" className="inline-block mt-4 px-4 py-2 bg-blue-600 text-white rounded-xl text-sm">Đăng nhập</a>
        </div>
      </div>
    );
  }

  if (new Date(invitation.expiresAt) < new Date()) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center max-w-md">
          <p className="text-2xl mb-2">⏰</p>
          <h1 className="text-xl font-bold text-slate-800 mb-2">Link hết hạn</h1>
          <p className="text-slate-500 text-sm">Lời mời này đã hết hạn. Vui lòng liên hệ Admin để được mời lại.</p>
        </div>
      </div>
    );
  }

  return (
    <AcceptInviteClient
      token={token}
      email={invitation.email}
      role={invitation.role}
    />
  );
}
