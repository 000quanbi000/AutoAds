"use client";

import { useState, useEffect, useMemo } from "react";
import {
  Rocket,
  Copy,
  FilePlus2,
  ShieldCheck,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Search,
  Sparkles,
  Building2,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface AdAccountItem {
  id: string;
  name: string;
  fbAccountId?: string | null;
  currency?: string;
  hasToken?: boolean;
}

interface CampaignItem {
  id: string;
  adAccountId: string;
  name: string;
  status: string;
  budget: number;
  spend: number;
  messagingConversations: number;
  conversions: number;
}

interface CreatedCampaignItem {
  id: string;
  fbCampaignId: string;
  name: string;
  status: "PAUSED";
  adsManagerUrl: string;
}

const SERVICE_PRESETS = [
  { label: "Mũi", code: "Mũi" },
  { label: "Ngực (NN)", code: "NN" },
  { label: "Mí", code: "Mí" },
  { label: "Hút mỡ (HM)", code: "HM" },
  { label: "Môi", code: "Môi" },
  { label: "Căng Da", code: "CangDa" },
  { label: "Filler", code: "Filler" },
];

const OBJECTIVE_OPTIONS = [
  { value: "OUTCOME_ENGAGEMENT", label: "Tin nhắn / Tương tác (Engagement)" },
  { value: "OUTCOME_SALES", label: "Doanh số / BĐTT (Sales)" },
  { value: "OUTCOME_LEADS", label: "Khách hàng tiềm năng (Leads)" },
  { value: "OUTCOME_TRAFFIC", label: "Lưu lượng truy cập (Traffic)" },
] as const;

function getTodayShortVn(): string {
  const now = new Date();
  const vn = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const dd = String(vn.getUTCDate()).padStart(2, "0");
  const mm = String(vn.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}`;
}

function formatVnd(n: number): string {
  return Math.round(n || 0).toLocaleString("vi-VN") + " đ";
}

export default function LauncherClient() {
  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState<AdAccountItem[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignItem[]>([]);
  const [staffPresets, setStaffPresets] = useState<string[]>(["Quân", "TuấnAnh", "Nam98"]);

  // Mode: clone (deep copy winning campaign) vs create (new draft campaign)
  const [mode, setMode] = useState<"clone" | "create">("clone");

  // Selection states
  const [adAccountId, setAdAccountId] = useState("");
  const [sourceCampaignId, setSourceCampaignId] = useState("");
  const [campaignSearch, setCampaignSearch] = useState("");
  const [deepCopy, setDeepCopy] = useState(true);

  // Create-mode options
  const [objective, setObjective] = useState<
    "OUTCOME_ENGAGEMENT" | "OUTCOME_SALES" | "OUTCOME_LEADS" | "OUTCOME_TRAFFIC"
  >("OUTCOME_ENGAGEMENT");
  const [budgetType, setBudgetType] = useState<"CBO" | "ABO">("CBO");
  const [dailyBudgetInput, setDailyBudgetInput] = useState("500000");

  // Naming builder states
  const [branchCode, setBranchCode] = useState<"HN" | "TC2">("HN");
  const [serviceCode, setServiceCode] = useState("NN");
  const [staffCode, setStaffCode] = useState("Quân");
  const [dateTag, setDateTag] = useState(() => getTodayShortVn());
  const [noteTag, setNoteTag] = useState("");
  const [customNameOverride, setCustomNameOverride] = useState("");
  const [copiesCount, setCopiesCount] = useState(1);

  // Submit states
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [createdList, setCreatedList] = useState<CreatedCampaignItem[]>([]);

  const inputClass =
    "w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 transition focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20";

  useEffect(() => {
    async function loadInitial() {
      setLoading(true);
      try {
        const [accRes, campRes, cfgRes] = await Promise.all([
          fetch("/api/ad-accounts"),
          fetch("/api/campaigns"),
          fetch("/api/sheet-reports/config"),
        ]);

        if (accRes.ok) {
          const accData: AdAccountItem[] = await accRes.json();
          const connected = (Array.isArray(accData) ? accData : []).filter(
            (a) => a.fbAccountId && a.hasToken !== false
          );
          // Khử trùng lặp tên TKQC theo fbAccountId để dropdown gọn gàng
          const uniqueMap = new Map<string, AdAccountItem>();
          for (const a of connected) {
            const key = (a.fbAccountId || a.id).replace(/^act_/, "");
            if (!uniqueMap.has(key)) uniqueMap.set(key, a);
          }
          const uniqueList = Array.from(uniqueMap.values());
          setAccounts(uniqueList);
          if (uniqueList.length > 0) {
            setAdAccountId(uniqueList[0].id);
          }
        }

        if (campRes.ok) {
          const campData = await campRes.json();
          setCampaigns(Array.isArray(campData) ? campData : []);
        }

        if (cfgRes.ok) {
          const cfgData = await cfgRes.json();
          if (Array.isArray(cfgData.profiles) && cfgData.profiles.length > 0) {
            const names = Array.from(
              new Set(
                cfgData.profiles
                  .map((p: { staffLabel?: string; profileName?: string }) =>
                    (p.staffLabel || p.profileName || "").trim()
                  )
                  .filter(Boolean)
              )
            ) as string[];
            if (names.length > 0) {
              setStaffPresets(names);
              setStaffCode(names[0]);
            }
          }
        }
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    }
    loadInitial();
  }, []);

  // Lọc các chiến dịch thuộc TKQC đang chọn (sắp xếp theo BĐTT & Chi tiêu để dễ chọn bài thắng)
  const accountCampaigns = useMemo(() => {
    const q = campaignSearch.trim().toLowerCase();
    return campaigns
      .filter((c) => c.adAccountId === adAccountId)
      .filter((c) => (!q ? true : c.name.toLowerCase().includes(q)))
      .sort((a, b) => (b.conversions || 0) - (a.conversions || 0) || (b.spend || 0) - (a.spend || 0));
  }, [campaigns, adAccountId, campaignSearch]);

  // Tự chọn chiến dịch đầu tiên khi đổi TKQC
  useEffect(() => {
    if (accountCampaigns.length > 0) {
      if (!accountCampaigns.some((c) => c.id === sourceCampaignId)) {
        setSourceCampaignId(accountCampaigns[0].id);
      }
    } else {
      setSourceCampaignId("");
    }
  }, [accountCampaigns, sourceCampaignId]);

  const autoGeneratedName = useMemo(() => {
    const parts = [
      staffCode.trim(),
      serviceCode.trim(),
      branchCode,
      dateTag.trim(),
      noteTag.trim(),
    ].filter(Boolean);
    return parts.join("_");
  }, [staffCode, serviceCode, branchCode, dateTag, noteTag]);

  const finalCampaignName = customNameOverride.trim() || autoGeneratedName;

  async function handleLaunch(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setCreatedList([]);

    if (!adAccountId) {
      setNotice({ type: "error", text: "Vui lòng chọn Tài khoản quảng cáo." });
      return;
    }
    if (mode === "clone" && !sourceCampaignId) {
      setNotice({
        type: "error",
        text: "Vui lòng chọn 1 chiến dịch mẫu để nhân bản (hoặc chuyển sang tab Tạo khung chiến dịch mới).",
      });
      return;
    }
    if (!finalCampaignName) {
      setNotice({ type: "error", text: "Vui lòng nhập Tên chiến dịch." });
      return;
    }

    setSubmitting(true);
    try {
      const budgetNum = parseInt(dailyBudgetInput.replace(/\D/g, ""), 10) || 0;
      const res = await fetch("/api/facebook/launch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          adAccountId,
          sourceCampaignId: mode === "clone" ? sourceCampaignId : undefined,
          deepCopy,
          name: finalCampaignName,
          copiesCount,
          objective,
          budgetType,
          dailyBudget: mode === "clone" ? (budgetNum > 0 ? budgetNum : 0) : budgetNum,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setNotice({
          type: "error",
          text: data.error || "Không thể lên chiến dịch trên Facebook.",
        });
        return;
      }

      setCreatedList(Array.isArray(data.created) ? data.created : []);
      setNotice({
        type: "success",
        text: `Đã tạo thành công ${data.createdCount} chiến dịch ở trạng thái TẠM DỪNG (PAUSED) trên "${data.adAccountName}"! Hãy mở Trình quản lý quảng cáo để kiểm tra và bật.`,
      });
    } catch {
      setNotice({ type: "error", text: "Lỗi kết nối khi gửi yêu cầu lên Facebook." });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6 pb-12 text-slate-100">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold text-white">
            <Rocket className="h-7 w-7 text-blue-400" />
            Lên Camp &amp; Nhân Bản Nhanh
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Nhân bản bài thắng hoặc tạo khung chiến dịch chuẩn cú pháp công ty (HN / TC2 + Dịch vụ + Nhân sự) trực tiếp lên Facebook.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-300">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          Chế độ An toàn: Luôn tạo ở trạng thái PAUSED (không tự tiêu tiền)
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setMode("clone");
            setDailyBudgetInput("");
          }}
          className={cn(
            "inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition",
            mode === "clone"
              ? "bg-blue-600 text-white shadow-lg shadow-blue-900/40"
              : "border border-slate-800 bg-slate-900/70 text-slate-300 hover:bg-slate-800 hover:text-white"
          )}
        >
          <Copy className="h-4 w-4" />
          Nhân bản chiến dịch thắng (Deep Copy)
        </button>

        <button
          type="button"
          onClick={() => {
            setMode("create");
            if (!dailyBudgetInput) setDailyBudgetInput("500000");
          }}
          className={cn(
            "inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition",
            mode === "create"
              ? "bg-emerald-600 text-white shadow-lg shadow-emerald-900/40"
              : "border border-slate-800 bg-slate-900/70 text-slate-300 hover:bg-slate-800 hover:text-white"
          )}
        >
          <FilePlus2 className="h-4 w-4" />
          Tạo khung chiến dịch mới (Draft)
        </button>
      </div>

      {/* Thông báo */}
      {notice && (
        <div
          className={cn(
            "flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm leading-relaxed",
            notice.type === "success"
              ? "border-emerald-800 bg-emerald-950/50 text-emerald-200"
              : "border-rose-800 bg-rose-950/50 text-rose-200"
          )}
        >
          {notice.type === "success" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-800 bg-[#1e293b]/60 py-16 text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-blue-400" />
          Đang tải danh sách tài khoản quảng cáo &amp; chiến dịch...
        </div>
      ) : (
        <form onSubmit={handleLaunch} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Cột trái: Chọn TKQC & Chiến dịch mẫu / Thông số */}
          <div className="space-y-5 lg:col-span-7">
            <div className="rounded-2xl border border-slate-800 bg-[#1e293b]/60 p-5 shadow-lg backdrop-blur-md space-y-4">
              <h2 className="text-base font-bold text-white border-b border-slate-800 pb-3">
                1. Chọn Tài khoản quảng cáo &amp; {mode === "clone" ? "Chiến dịch mẫu" : "Thông số chiến dịch"}
              </h2>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">
                  Tài khoản quảng cáo (TKQC / BM) *
                </label>
                <select
                  value={adAccountId}
                  onChange={(e) => setAdAccountId(e.target.value)}
                  className={inputClass}
                >
                  {accounts.length === 0 ? (
                    <option value="">Chưa có TKQC nào kết nối Facebook</option>
                  ) : (
                    accounts.map((acc) => (
                      <option key={acc.id} value={acc.id} className="bg-slate-900 text-white">
                        {acc.name} ({acc.fbAccountId})
                      </option>
                    ))
                  )}
                </select>
              </div>

              {mode === "clone" ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                      Chọn chiến dịch thắng để nhân bản ({accountCampaigns.length} CD)
                    </label>
                    <div className="relative w-52">
                      <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
                      <input
                        type="text"
                        value={campaignSearch}
                        onChange={(e) => setCampaignSearch(e.target.value)}
                        placeholder="Tìm tên chiến dịch..."
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 pl-8 pr-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {accountCampaigns.length === 0 ? (
                    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-xs text-slate-400">
                      Chưa có chiến dịch nào trong TKQC này (hãy vào trang Báo cáo bấm <strong>Đồng bộ FB</strong> hoặc chuyển sang tab <strong>Tạo khung chiến dịch mới</strong>).
                    </div>
                  ) : (
                    <div className="max-h-64 space-y-1.5 overflow-auto pr-1">
                      {accountCampaigns.slice(0, 40).map((c) => {
                        const selected = c.id === sourceCampaignId;
                        const cpBuy = c.conversions > 0 ? c.spend / c.conversions : 0;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setSourceCampaignId(c.id)}
                            className={cn(
                              "w-full rounded-xl border p-3 text-left transition",
                              selected
                                ? "border-blue-500 bg-blue-600/20 shadow"
                                : "border-slate-800 bg-slate-950/60 hover:border-slate-700 hover:bg-slate-900"
                            )}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="truncate text-xs font-semibold text-white">{c.name}</p>
                              <span
                                className={cn(
                                  "shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold",
                                  c.status === "ACTIVE"
                                    ? "bg-emerald-500/20 text-emerald-300"
                                    : "bg-slate-800 text-slate-400"
                                )}
                              >
                                {c.status}
                              </span>
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                              <span>
                                Chi tiêu: <strong className="text-slate-200">{formatVnd(c.spend)}</strong>
                              </span>
                              <span>
                                MSG: <strong className="text-sky-300">{c.messagingConversations || 0}</strong>
                              </span>
                              <span>
                                BĐTT: <strong className="text-emerald-400">{c.conversions || 0}</strong>
                              </span>
                              {cpBuy > 0 && (
                                <span>
                                  CP/BĐTT: <strong className="text-amber-300">{formatVnd(cpBuy)}</strong>
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-200">
                      <input
                        type="checkbox"
                        checked={deepCopy}
                        onChange={(e) => setDeepCopy(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-600 bg-slate-950 text-blue-500"
                      />
                      Sao chép đầy đủ AdSet, Target, Pixel &amp; Bài viết (Deep Copy)
                    </label>

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                        Đổi ngân sách CBO mới (để trống = giữ nguyên)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={dailyBudgetInput}
                        onChange={(e) => setDailyBudgetInput(e.target.value.replace(/\D/g, ""))}
                        placeholder="VD: 500000"
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">
                      Mục tiêu chiến dịch (Objective)
                    </label>
                    <select
                      value={objective}
                      onChange={(e) =>
                        setObjective(
                          e.target.value as
                            | "OUTCOME_ENGAGEMENT"
                            | "OUTCOME_SALES"
                            | "OUTCOME_LEADS"
                            | "OUTCOME_TRAFFIC"
                        )
                      }
                      className={inputClass}
                    >
                      {OBJECTIVE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value} className="bg-slate-900 text-white">
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">
                        Loại ngân sách
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {(["CBO", "ABO"] as const).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setBudgetType(t)}
                            className={cn(
                              "rounded-xl border py-2.5 text-xs font-bold transition",
                              budgetType === t
                                ? "border-blue-500 bg-blue-600 text-white"
                                : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
                            )}
                          >
                            {t === "CBO" ? "CBO (Chiến dịch)" : "ABO (Nhóm QC)"}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">
                        Ngân sách ngày (VNĐ)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        disabled={budgetType === "ABO"}
                        value={dailyBudgetInput}
                        onChange={(e) => setDailyBudgetInput(e.target.value.replace(/\D/g, ""))}
                        placeholder="500000"
                        className={cn(inputClass, budgetType === "ABO" && "opacity-50")}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Cột phải: Bộ đặt tên chuẩn cú pháp công ty + Submit */}
          <div className="space-y-5 lg:col-span-5">
            <div className="rounded-2xl border border-slate-800 bg-[#1e293b]/60 p-5 shadow-lg backdrop-blur-md space-y-4">
              <h2 className="flex items-center gap-2 text-base font-bold text-white border-b border-slate-800 pb-3">
                <Sparkles className="h-4 w-4 text-amber-400" />
                2. Đặt tên chuẩn cú pháp công ty
              </h2>

              {/* Cơ sở */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">
                  Cơ sở
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { code: "HN", label: "Hà Nội (HN)" },
                      { code: "TC2", label: "TP.HCM (TC2)" },
                    ] as const
                  ).map((b) => (
                    <button
                      key={b.code}
                      type="button"
                      onClick={() => {
                        setBranchCode(b.code);
                        setCustomNameOverride("");
                      }}
                      className={cn(
                        "inline-flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold transition",
                        branchCode === b.code
                          ? b.code === "HN"
                            ? "border-blue-500 bg-blue-600 text-white"
                            : "border-orange-500 bg-orange-600 text-white"
                          : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
                      )}
                    >
                      <Building2 className="h-3.5 w-3.5" />
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Dịch vụ */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">
                  Dịch vụ
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {SERVICE_PRESETS.map((s) => (
                    <button
                      key={s.code}
                      type="button"
                      onClick={() => {
                        setServiceCode(s.code);
                        setCustomNameOverride("");
                      }}
                      className={cn(
                        "rounded-lg border px-2.5 py-1 text-xs font-semibold transition",
                        serviceCode === s.code
                          ? "border-emerald-500 bg-emerald-600 text-white"
                          : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
                      )}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={serviceCode}
                  onChange={(e) => {
                    setServiceCode(e.target.value);
                    setCustomNameOverride("");
                  }}
                  placeholder="Hoặc gõ tên dịch vụ khác..."
                  className={inputClass}
                />
              </div>

              {/* Nhân sự */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">
                  Nhân sự phụ trách
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {staffPresets.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        setStaffCode(st);
                        setCustomNameOverride("");
                      }}
                      className={cn(
                        "rounded-lg border px-2.5 py-1 text-xs font-semibold transition",
                        staffCode === st
                          ? "border-indigo-500 bg-indigo-600 text-white"
                          : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
                      )}
                    >
                      {st}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={staffCode}
                  onChange={(e) => {
                    setStaffCode(e.target.value);
                    setCustomNameOverride("");
                  }}
                  placeholder="Tên nhân sự (VD: Quân, TuấnAnh, Nam98)..."
                  className={inputClass}
                />
              </div>

              {/* Ngày & Ghi chú & Số lượng */}
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-400">Ngày</label>
                  <input
                    type="text"
                    value={dateTag}
                    onChange={(e) => {
                      setDateTag(e.target.value);
                      setCustomNameOverride("");
                    }}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-400">Ghi chú</label>
                  <input
                    type="text"
                    value={noteTag}
                    onChange={(e) => {
                      setNoteTag(e.target.value);
                      setCustomNameOverride("");
                    }}
                    placeholder="VD: Scale"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-400">Số lượng</label>
                  <select
                    value={copiesCount}
                    onChange={(e) => setCopiesCount(Number(e.target.value))}
                    className={inputClass}
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n} className="bg-slate-900 text-white">
                        {n} camp
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Preview tên cuối cùng */}
              <div className="rounded-xl border border-blue-800/60 bg-blue-950/30 p-3.5">
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-blue-300">
                  Tên chiến dịch sẽ tạo trên Facebook (có thể sửa tay)
                </label>
                <input
                  type="text"
                  value={finalCampaignName}
                  onChange={(e) => setCustomNameOverride(e.target.value)}
                  className="w-full rounded-lg border border-blue-700/60 bg-slate-950 px-3 py-2 text-sm font-bold text-white focus:border-blue-400 focus:outline-none"
                />
                {copiesCount > 1 && (
                  <p className="mt-1.5 text-[11px] text-blue-300/80">
                    Sẽ tự đánh số: <strong>{finalCampaignName} #1</strong> → <strong>#{copiesCount}</strong>
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting || accounts.length === 0}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-blue-900/40 transition hover:bg-blue-500 disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Rocket className="h-4 w-4" />
                )}
                {submitting
                  ? "Đang gửi lên Facebook..."
                  : mode === "clone"
                  ? `Nhân bản ${copiesCount} camp (Trạng thái PAUSED)`
                  : `Tạo ${copiesCount} khung camp (Trạng thái PAUSED)`}
              </button>
            </div>

            {/* Danh sách chiến dịch vừa tạo thành công */}
            {createdList.length > 0 && (
              <div className="rounded-2xl border border-emerald-800/60 bg-emerald-950/30 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-emerald-200">
                    ✅ Chiến dịch vừa tạo (PAUSED)
                  </h3>
                  <a
                    href={createdList[0].adsManagerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
                  >
                    Mở Ads Manager
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
                <div className="space-y-1.5">
                  {createdList.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between rounded-lg border border-emerald-800/40 bg-slate-950/70 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-white">{c.name}</p>
                        <p className="text-[11px] font-mono text-slate-400">FB ID: {c.fbCampaignId}</p>
                      </div>
                      <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                        PAUSED
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
