import Link from "next/link";
import { ShieldAlert } from "lucide-react";

export default function ForbiddenPage() {
  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="text-center">
        <div className="inline-flex items-center justify-center w-20 h-20 bg-red-500/10 border border-red-500/20 rounded-2xl mb-6">
          <ShieldAlert className="w-10 h-10 text-red-400" />
        </div>
        <h1 className="text-4xl font-bold text-white mb-2">403</h1>
        <p className="text-xl font-medium text-slate-300 mb-2">Không có quyền truy cập</p>
        <p className="text-slate-500 mb-8 max-w-sm mx-auto text-sm">
          Bạn không có quyền truy cập vào trang này. Vui lòng liên hệ Admin để được cấp quyền.
        </p>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-xl transition-colors"
        >
          Quay về Dashboard
        </Link>
      </div>
    </div>
  );
}
