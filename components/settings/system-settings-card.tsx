"use client";

import { useState, useEffect } from "react";
import { Sliders, Save, Loader2, CheckCircle2, AlertCircle } from "lucide-react";

export default function SystemSettingsCard() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [usdToVndRate, setUsdToVndRate] = useState("25500");
  const [highCpaVnd, setHighCpaVnd] = useState("700000");
  const [noPurchaseSpendVnd, setNoPurchaseSpendVnd] = useState("800000");
  const [fatigueFreqWarning, setFatigueFreqWarning] = useState("2.2");
  const [fatigueFreqDanger, setFatigueFreqDanger] = useState("3.5");
  const [snapshotRetentionDays, setSnapshotRetentionDays] = useState("90");
  const [logRetentionDays, setLogRetentionDays] = useState("60");
  const [presetsText, setPresetsText] = useState("Ngực, Mũi, Mí, Căng da, Hút mỡ, Phun xăm");
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.settings) {
          const s = d.settings;
          setUsdToVndRate(String(s.usdToVndRate ?? 25500));
          setHighCpaVnd(String(s.highCpaVnd ?? 700000));
          setNoPurchaseSpendVnd(String(s.noPurchaseSpendVnd ?? 800000));
          setFatigueFreqWarning(String(s.fatigueFreqWarning ?? 2.2));
          setFatigueFreqDanger(String(s.fatigueFreqDanger ?? 3.5));
          setSnapshotRetentionDays(String(s.snapshotRetentionDays ?? 90));
          setLogRetentionDays(String(s.logRetentionDays ?? 60));
          if (Array.isArray(s.savedServicePresets) && s.savedServicePresets.length > 0) {
            setPresetsText(s.savedServicePresets.join(", "));
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          usdToVndRate: Number(usdToVndRate),
          highCpaVnd: Number(highCpaVnd),
          noPurchaseSpendVnd: Number(noPurchaseSpendVnd),
          fatigueFreqWarning: Number(fatigueFreqWarning),
          fatigueFreqDanger: Number(fatigueFreqDanger),
          snapshotRetentionDays: Number(snapshotRetentionDays),
          logRetentionDays: Number(logRetentionDays),
          savedServicePresets: presetsText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) {
        setNotice({ type: "error", text: d.error || "Không thể lưu cấu hình." });
      } else {
        setNotice({
          type: "success",
          text: "Đã lưu cấu hình hệ thống động! Áp dụng ngay cho Dashboard, CPA Monitor, Sức khỏe chiến dịch và Dọn DB tự động.",
        });
      }
    } catch {
      setNotice({ type: "error", text: "Lỗi kết nối máy chủ." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSave}
      className="bg-[#1e293b]/50 backdrop-blur-md rounded-2xl border border-slate-800 p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-bold text-sm text-white">
              Cấu hình Hệ thống Động (Tỷ giá · Ngưỡng Cảnh báo · Dọn DB tự động)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Thay đổi trực tiếp không cần sửa code hay redeploy — áp dụng toàn hệ thống
            </p>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving || loading}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer shrink-0"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          Lưu cấu hình
        </button>
      </div>

      {loading ? (
        <div className="py-6 text-center text-xs text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin mx-auto mb-1 text-indigo-400" />
          Đang tải cấu hình...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div className="p-3.5 bg-[#0f172a]/70 border border-slate-800 rounded-xl space-y-1.5">
              <label className="text-slate-400 font-semibold block">Tỷ giá USD → VNĐ</label>
              <input
                type="number"
                min={1000}
                max={100000}
                value={usdToVndRate}
                onChange={(e) => setUsdToVndRate(e.target.value)}
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm font-bold text-emerald-400 focus:outline-none focus:border-indigo-500"
              />
              <p className="text-[10px] text-slate-500">Quy đổi TKQC tiền USD về VNĐ trên Dashboard &amp; Monitor</p>
            </div>

            <div className="p-3.5 bg-[#0f172a]/70 border border-slate-800 rounded-xl space-y-1.5">
              <label className="text-slate-400 font-semibold block">Ngưỡng CPA cao (VNĐ / BĐTT)</label>
              <input
                type="number"
                min={10000}
                value={highCpaVnd}
                onChange={(e) => setHighCpaVnd(e.target.value)}
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm font-bold text-amber-400 focus:outline-none focus:border-indigo-500"
              />
              <p className="text-[10px] text-slate-500">Cron 30p tự báo Telegram khi CP/BĐTT vượt mức này</p>
            </div>

            <div className="p-3.5 bg-[#0f172a]/70 border border-slate-800 rounded-xl space-y-1.5">
              <label className="text-slate-400 font-semibold block">Chi tiêu cao 0 BĐTT (VNĐ)</label>
              <input
                type="number"
                min={10000}
                value={noPurchaseSpendVnd}
                onChange={(e) => setNoPurchaseSpendVnd(e.target.value)}
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm font-bold text-rose-400 focus:outline-none focus:border-indigo-500"
              />
              <p className="text-[10px] text-slate-500">Báo Telegram khi camp tiêu quá mức này mà 0 BĐTT</p>
            </div>

            <div className="p-3.5 bg-[#0f172a]/70 border border-slate-800 rounded-xl space-y-1.5">
              <label className="text-slate-400 font-semibold block">Frequency cảnh báo mỏi bài</label>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="text-[10px] text-amber-400 block mb-0.5">Sắp mỏi</span>
                  <input
                    type="number"
                    step="0.1"
                    min={1.1}
                    max={10}
                    value={fatigueFreqWarning}
                    onChange={(e) => setFatigueFreqWarning(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs font-bold text-amber-300 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <span className="text-[10px] text-rose-400 block mb-0.5">Mỏi nặng</span>
                  <input
                    type="number"
                    step="0.1"
                    min={1.5}
                    max={20}
                    value={fatigueFreqDanger}
                    onChange={(e) => setFatigueFreqDanger(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs font-bold text-rose-400 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
              <p className="text-[10px] text-slate-500">Áp dụng cho Soi bài QC &amp; Chấm điểm sức khỏe</p>
            </div>

            <div className="p-3.5 bg-[#0f172a]/70 border border-slate-800 rounded-xl space-y-1.5">
              <label className="text-slate-400 font-semibold block">Tự dọn DB cũ (Ngày lưu trữ)</label>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="text-[10px] text-slate-400 block mb-0.5">Snapshots</span>
                  <input
                    type="number"
                    min={7}
                    max={365}
                    value={snapshotRetentionDays}
                    onChange={(e) => setSnapshotRetentionDays(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs font-bold text-sky-300 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block mb-0.5">Logs / Alerts</span>
                  <input
                    type="number"
                    min={7}
                    max={365}
                    value={logRetentionDays}
                    onChange={(e) => setLogRetentionDays(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs font-bold text-sky-300 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
              <p className="text-[10px] text-slate-500">Tự động xóa bản ghi cũ hơn số ngày này để NeonDB luôn nhanh</p>
            </div>

            <div className="p-3.5 bg-[#0f172a]/70 border border-slate-800 rounded-xl space-y-1.5">
              <label className="text-slate-400 font-semibold block">Bộ từ khóa Dịch vụ nhanh</label>
              <input
                type="text"
                value={presetsText}
                onChange={(e) => setPresetsText(e.target.value)}
                placeholder="Ngực, Mũi, Mí, Căng da, Hút mỡ"
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
              />
              <p className="text-[10px] text-slate-500">Phân cách bằng dấu phẩy</p>
            </div>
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
        </>
      )}
    </form>
  );
}
