import { db } from "@/lib/db";
import { decryptToken } from "@/lib/crypto";
import {
  fetchFacebookCampaignInsightsBatch,
  extractRawFbCampaignId,
  type CampaignInsightSnapshotItem,
} from "@/lib/facebook-api";
import { sendHourlySummaryToTelegram } from "@/lib/telegram";

export interface ServiceKeywordRule {
  serviceName: string;
  keywords: string[];
}

export type SheetTimeSlot = "17h" | "24h";

export interface SheetServiceAggregate {
  serviceName: string;
  keywords: string[];
  msg: number;
  spend: number;
  purchases: number;
  matchedCampaignCount: number;
  matchedCampaignNames: string[];
}

export interface SheetPushResult {
  ok: boolean;
  configId?: string;
  profileName?: string;
  ownerId: string;
  ownerName: string;
  sheetTabName: string;
  branchFilter?: string;
  dateYmd: string;
  dateStr: string;
  timeSlot: SheetTimeSlot;
  syncedAccounts: number;
  syncErrors: number;
  savedToAppCount?: number;
  sheetSkipped?: boolean;
  items: SheetServiceAggregate[];
  unmatchedCampaigns: Array<{ name: string; spend: number; msg: number; purchases: number }>;
  webhookResponse?: {
    ok: boolean;
    updatedCount?: number;
    appendedCount?: number;
    notFoundCount?: number;
    error?: string;
    results?: Array<{ serviceName: string; status: string; row?: number; message?: string }>;
  };
  error?: string;
}

const DEFAULT_USD_TO_VND = Number(process.env.USD_TO_VND_RATE || 25500);

export function normalizeVietnameseText(text: string): string {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Lấy ngày hiện tại / hôm qua theo múi giờ Việt Nam (UTC+7)
 */
export function getVietnamDateInfo(offsetDays = 0): { ymd: string; dmy: string } {
  const now = new Date();
  const vnMs = now.getTime() + 7 * 60 * 60 * 1000 + offsetDays * 24 * 60 * 60 * 1000;
  const d = new Date(vnMs);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  return {
    ymd: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    dmy: `${day}/${month}/${year}`,
  };
}

export function ymdToDmy(ymd: string): string {
  const m = ymd.match(/^(\d{4})-0?(\d{1,2})-0?(\d{1,2})$/);
  if (!m) return ymd;
  return `${parseInt(m[3], 10)}/${parseInt(m[2], 10)}/${m[1]}`;
}

export function parseServiceRules(raw: unknown): ServiceKeywordRule[] {
  if (!Array.isArray(raw)) return [];
  const result: ServiceKeywordRule[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as { serviceName?: unknown; keywords?: unknown };
    const serviceName = String(obj.serviceName || "").trim();
    if (!serviceName) continue;
    const keywords = Array.isArray(obj.keywords)
      ? obj.keywords
          .map((k) => String(k || "").trim())
          .filter(Boolean)
      : String(obj.keywords || "")
          .split(",")
          .map((k) => k.trim())
          .filter(Boolean);
    result.push({
      serviceName,
      keywords: keywords.length > 0 ? keywords : [serviceName],
    });
  }
  return result;
}

/**
 * Bộ từ điển dịch vụ Thẩm mỹ / PTTM phổ biến để tự động nhận diện từ tên chiến dịch Facebook
 */
const BUILTIN_SERVICE_DICTIONARY: Array<{
  serviceName: string;
  patterns: string[];
}> = [
  {
    serviceName: "Ngực",
    patterns: [
      "nguc",
      "nang nguc",
      "treo sa tre",
      "sa tre",
      "thu quang",
      "thu nho nguc",
      "tui nguc",
      "mentor",
      "motiva",
      "v1",
    ],
  },
  {
    serviceName: "Mũi",
    patterns: [
      "mui",
      "nang mui",
      "cau truc",
      "boc sun",
      "thu gon canh mui",
      "canh mui",
      "sua mui",
      "sun suon",
      "megaderm",
      "surgiform",
    ],
  },
  {
    serviceName: "Mắt",
    patterns: [
      "mat",
      "cat mi",
      "bam mi",
      "nhan mi",
      "lay mo mi",
      "treo cung",
      "cung may",
      "mo goc mat",
      "sup mi",
      "mi mat",
    ],
  },
  {
    serviceName: "Hút mỡ",
    patterns: [
      "hut mo",
      "mo bung",
      "thanh bung",
      "tao hinh bung",
      "cat da thua",
      "eo thon",
      "bap tay",
      "hut mo dui",
      "v2",
    ],
  },
  {
    serviceName: "Mông",
    patterns: ["mong", "nang mong", "cay mo mong", "v3"],
  },
  {
    serviceName: "Cằm",
    patterns: ["cam", "don cam", "truot cam", "nong cam"],
  },
  {
    serviceName: "Môi",
    patterns: ["moi", "tao hinh moi", "cat moi", "tiem moi", "phun moi"],
  },
  {
    serviceName: "Thái dương",
    patterns: ["thai duong", "don thai duong", "cay mo thai duong"],
  },
  {
    serviceName: "Căng da",
    patterns: ["cang da", "cang chi", "tre hoa", "nang co", "smas", "hifu", "thermage"],
  },
  {
    serviceName: "Filler / Botox",
    patterns: ["filler", "botox", "meso", "bap", "cang bong"],
  },
  {
    serviceName: "Da liễu",
    patterns: ["tri nam", "nam da", "tri mun", "tri seo", "laser", "peel", "tam trang"],
  },
  {
    serviceName: "Hàm mặt",
    patterns: ["got ham", "ha go ma", "go ma", "ham ho", "ham mom"],
  },
  {
    serviceName: "Thẩm mỹ vùng kín",
    patterns: ["co be", "vung kin", "se khit", "tmvk"],
  },
];

function campaignMatchesKeyword(normCampaignName: string, rawKeyword: string): boolean {
  const normKw = normalizeVietnameseText(rawKeyword);
  if (!normKw) return false;
  // Nếu từ khóa ngắn (<= 3 ký tự như "v1", "mui", "mat", "cam", "moi") thì ưu tiên khớp ranh giới từ để tránh khớp nhầm
  if (normKw.length <= 3) {
    const escaped = normKw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i");
    return regex.test(normCampaignName);
  }
  return normCampaignName.includes(normKw);
}

/**
 * Kiểm tra tên chiến dịch có khớp từ khóa nhân sự & cơ sở (HN / HCM) hay không
 */
export function campaignMatchesStaffAndBranch(
  campaignName: string,
  staffKeywordsRaw?: string | null,
  branchFilter?: string | null
): boolean {
  const norm = normalizeVietnameseText(campaignName);

  // 1. Lọc theo cơ sở (HN = Hà Nội, HCM = TC2)
  const br = (branchFilter || "ALL").toUpperCase();
  if (br === "HN" && !campaignMatchesKeyword(norm, "hn")) {
    return false;
  }
  if (br === "HCM" && !campaignMatchesKeyword(norm, "tc2")) {
    return false;
  }

  // 2. Lọc theo từ khóa tên nhân sự trong tên chiến dịch (nếu có nhập)
  const staffKws = String(staffKeywordsRaw || "")
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
  if (staffKws.length > 0) {
    const hit = staffKws.some((kw) => campaignMatchesKeyword(norm, kw));
    if (!hit) return false;
  }

  return true;
}

/**
 * Tự động quét danh sách chiến dịch hiện có của 1 nhân sự (có lọc theo từ khóa tên NV & cơ sở nếu nhập)
 */
export async function suggestServicesForOwner(
  ownerId: string,
  options?: { staffKeywords?: string; branchFilter?: string }
): Promise<{
  suggested: Array<{
    serviceName: string;
    keywords: string[];
    matchedCount: number;
    sampleCampaigns: string[];
  }>;
  unmatchedCampaigns: string[];
  totalCampaignsScanned: number;
}> {
  const owner = await db.user.findUnique({
    where: { id: ownerId },
    select: { role: true },
  });
  const isAdmin = owner?.role === "ADMIN";

  const campaigns = await db.campaign.findMany({
    where: isAdmin ? {} : { adAccount: { ownerId } },
    select: {
      id: true,
      name: true,
      spend: true,
    },
    orderBy: { spend: "desc" },
  });

  // Khử trùng lặp tên chiến dịch + áp dụng lọc tên nhân sự & cơ sở
  const uniqueNames = Array.from(new Set(campaigns.map((c) => c.name.trim()).filter(Boolean))).filter(
    (name) => campaignMatchesStaffAndBranch(name, options?.staffKeywords, options?.branchFilter)
  );
  const matchedNameSet = new Set<string>();
  const suggested: Array<{
    serviceName: string;
    keywords: string[];
    matchedCount: number;
    sampleCampaigns: string[];
  }> = [];

  for (const entry of BUILTIN_SERVICE_DICTIONARY) {
    const matchedCampaigns: string[] = [];
    const hitPatterns = new Set<string>();

    for (const campName of uniqueNames) {
      const norm = normalizeVietnameseText(campName);
      let matched = false;
      for (const pat of entry.patterns) {
        if (campaignMatchesKeyword(norm, pat)) {
          hitPatterns.add(pat);
          matched = true;
        }
      }
      if (matched) {
        matchedCampaigns.push(campName);
        matchedNameSet.add(campName);
      }
    }

    if (matchedCampaigns.length > 0) {
      suggested.push({
        serviceName: entry.serviceName,
        keywords: Array.from(hitPatterns),
        matchedCount: matchedCampaigns.length,
        sampleCampaigns: matchedCampaigns.slice(0, 5),
      });
    }
  }

  // Sắp xếp theo số chiến dịch khớp nhiều nhất
  suggested.sort((a, b) => b.matchedCount - a.matchedCount);

  const unmatchedCampaigns = uniqueNames.filter((name) => !matchedNameSet.has(name)).slice(0, 30);

  return {
    suggested,
    unmatchedCampaigns,
    totalCampaignsScanned: uniqueNames.length,
  };
}

/**
 * Gom nhóm danh sách chiến dịch theo danh sách dịch vụ & từ khóa của nhân sự
 */
export function aggregateCampaignsByServices(
  campaigns: Array<{
    campaignId: string;
    campaignName: string;
    spend: number;
    messagingConversations: number;
    conversions: number;
    currency?: string;
  }>,
  serviceRules: ServiceKeywordRule[]
): {
  items: SheetServiceAggregate[];
  unmatchedCampaigns: Array<{ name: string; spend: number; msg: number; purchases: number }>;
} {
  // Khử trùng lặp theo raw Facebook Campaign ID (tránh cộng đúp nếu trùng TKQC)
  const dedupedMap = new Map<
    string,
    {
      campaignName: string;
      spendVnd: number;
      msg: number;
      purchases: number;
    }
  >();

  for (const c of campaigns) {
    const rawId = extractRawFbCampaignId(c.campaignId);
    const spendVnd =
      c.currency && c.currency.toUpperCase() === "USD"
        ? c.spend * DEFAULT_USD_TO_VND
        : c.spend;

    const existing = dedupedMap.get(rawId);
    if (!existing || spendVnd > existing.spendVnd) {
      dedupedMap.set(rawId, {
        campaignName: c.campaignName,
        spendVnd,
        msg: c.messagingConversations || 0,
        purchases: c.conversions || 0,
      });
    }
  }

  const dedupedList = Array.from(dedupedMap.values());
  const matchedIndices = new Set<number>();

  const items: SheetServiceAggregate[] = serviceRules.map((rule) => {
    let msg = 0;
    let spend = 0;
    let purchases = 0;
    const matchedCampaignNames: string[] = [];

    dedupedList.forEach((camp, idx) => {
      // Mỗi chiến dịch chỉ được tính vào tối đa 1 dịch vụ (tránh cộng đúp khi 2 dịch vụ có từ khóa chồng lấn)
      if (matchedIndices.has(idx)) return;
      const normName = normalizeVietnameseText(camp.campaignName);
      const isMatch = rule.keywords.some((kw) => campaignMatchesKeyword(normName, kw));
      if (isMatch) {
        msg += camp.msg;
        spend += camp.spendVnd;
        purchases += camp.purchases;
        matchedCampaignNames.push(camp.campaignName);
        matchedIndices.add(idx);
      }
    });

    return {
      serviceName: rule.serviceName,
      keywords: rule.keywords,
      msg,
      spend: Math.round(spend),
      purchases,
      matchedCampaignCount: matchedCampaignNames.length,
      matchedCampaignNames,
    };
  });

  const unmatchedCampaigns = dedupedList
    .filter((_, idx) => !matchedIndices.has(idx))
    .filter((c) => c.spendVnd > 0 || c.msg > 0 || c.purchases > 0)
    .map((c) => ({
      name: c.campaignName,
      spend: Math.round(c.spendVnd),
      msg: c.msg,
      purchases: c.purchases,
    }))
    .sort((a, b) => b.spend - a.spend);

  return { items, unmatchedCampaigns };
}

/**
 * Tách danh sách ID TKQC hoặc 4-5 số cuối ID Ads (VD: "0397, 0229, 30581" hoặc "act_1234560397")
 */
export function parseAssignedIdTokens(raw?: string | null): string[] {
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(/[\s,;]+/)
        .map((x) => x.trim().replace(/^act_/i, ""))
        .filter((x) => x.length >= 3)
    )
  );
}

/**
 * Kiểm tra fbAccountId có khớp với danh sách ID Ads (hoặc 4-5 số cuối ID Ads) của nhân sự không.
 */
export function adAccountMatchesAssignedIds(
  fbAccountId: string | null | undefined,
  assignedIds: string | null | undefined
): boolean {
  const tokens = parseAssignedIdTokens(assignedIds);
  if (tokens.length === 0 || !fbAccountId) return false;
  const clean = fbAccountId.trim().replace(/^act_/i, "");
  return tokens.some(
    (tok) =>
      clean === tok ||
      (tok.length >= 4 && clean.endsWith(tok)) ||
      (clean.length >= 4 && tok.endsWith(clean))
  );
}

/**
 * Quét trực tiếp số liệu insights 1 ngày từ Facebook cho toàn bộ TKQC của 1 ownerId
 * (Nếu là ADMIN: tự động quét toàn bộ TKQC đã kết nối của cả công ty, khử trùng lặp theo fbAccountId để không quét đúp)
 */
export async function fetchOwnerFacebookInsightsForDate(
  ownerId: string,
  dateYmd: string,
  filterHint?: { staffKeywords?: string; branchFilter?: string; assignedAdAccountIds?: string },
  untilYmd?: string
): Promise<{
  items: CampaignInsightSnapshotItem[];
  syncedAccounts: number;
  syncErrors: number;
  totalAccounts: number;
  firstError?: string;
}> {
  const owner = await db.user.findUnique({
    where: { id: ownerId },
    select: { role: true },
  });
  const isAdmin = owner?.role === "ADMIN";

  // Ưu tiên lọc thẳng theo danh sách ID Ads (4-5 số cuối hoặc full act_xxx) nếu nhân sự đã khai báo -> siêu nhanh & chính xác 100%
  const assignedTokens = parseAssignedIdTokens(filterHint?.assignedAdAccountIds);
  const isMultiDayRange = Boolean(untilYmd && untilYmd !== dateYmd);

  // Chỉ thu hẹp TKQC theo db.campaign (chiến dịch hôm nay) khi quét 1 ngày đơn lẻ;
  // Khi quét khoảng nhiều ngày (VD 1/10 -> 31/12), PHẢI quét đủ toàn bộ TKQC để không bỏ sót các TKQC chạy tháng cũ!
  let targetAdAccountIds: Set<string> | null = null;
  if (!isMultiDayRange && assignedTokens.length === 0 && filterHint?.staffKeywords && filterHint.staffKeywords.trim().length > 0) {
    const dbCamps = await db.campaign.findMany({
      where: isAdmin ? {} : { adAccount: { ownerId } },
      select: { adAccountId: true, name: true },
    });
    const matchedAccIds = new Set<string>();
    for (const c of dbCamps) {
      if (campaignMatchesStaffAndBranch(c.name, filterHint.staffKeywords, filterHint.branchFilter)) {
        matchedAccIds.add(c.adAccountId);
      }
    }
    if (matchedAccIds.size > 0) {
      targetAdAccountIds = matchedAccIds;
    }
  }

  let rawAccounts = await db.adAccount.findMany({
    where: {
      ...(isAdmin ? {} : { ownerId }),
      ...(targetAdAccountIds ? { id: { in: Array.from(targetAdAccountIds) } } : {}),
      fbAccountId: { not: null },
      accessToken: { not: null },
    },
    select: {
      id: true,
      ownerId: true,
      fbAccountId: true,
      name: true,
      currency: true,
      accessToken: true,
      updatedAt: true,
    },
    orderBy: { updatedAt: "desc" },
  });

  if (assignedTokens.length > 0) {
    const byAssigned = rawAccounts.filter((acc) =>
      adAccountMatchesAssignedIds(acc.fbAccountId, filterHint?.assignedAdAccountIds)
    );
    if (byAssigned.length > 0) {
      rawAccounts = byAssigned;
    }
  }

  // Khử trùng lặp theo fbAccountId (ưu tiên bản ghi thuộc chính ownerId hoặc cập nhật mới nhất)
  const dedupMap = new Map<string, (typeof rawAccounts)[number]>();
  for (const acc of rawAccounts) {
    const key = (acc.fbAccountId || acc.id).replace(/^act_/, "");
    const existing = dedupMap.get(key);
    if (!existing) {
      dedupMap.set(key, acc);
    } else if (acc.ownerId === ownerId && existing.ownerId !== ownerId) {
      dedupMap.set(key, acc);
    }
  }
  const adAccounts = Array.from(dedupMap.values());

  // Quét tốc độ cao bằng Meta Graph Batch API (gom tới 25 TKQC vào 1 HTTP POST duy nhất!)
  const { items, syncedAccounts, syncErrors, firstError } =
    await fetchFacebookCampaignInsightsBatch(adAccounts, dateYmd, untilYmd || dateYmd);

  return {
    items,
    syncedAccounts,
    syncErrors,
    totalAccounts: adAccounts.length,
    firstError,
  };
}

/**
 * Chạy tổng hợp & đẩy báo cáo cho 1 hồ sơ SheetReportConfig cụ thể (hỗ trợ lọc theo từ khóa tên NV + cơ sở HN/HCM)
 */
export async function pushSheetReportForConfig(params: {
  configId: string;
  timeSlot: SheetTimeSlot;
  dateYmd?: string;
  syncFromFacebook?: boolean;
  dryRun?: boolean;
  pushToSheet?: boolean;
  prefetchedCampaigns?: CampaignInsightSnapshotItem[];
  prefetchedSyncStats?: {
    syncedAccounts: number;
    syncErrors: number;
    totalAccounts?: number;
    firstError?: string;
  };
}): Promise<SheetPushResult> {
  const config = await db.sheetReportConfig.findUnique({
    where: { id: params.configId },
    include: {
      owner: { select: { id: true, name: true, email: true } },
    },
  });

  const defaultDate = getVietnamDateInfo(params.timeSlot === "24h" ? -1 : 0);
  const dateYmd =
    params.dateYmd && /^\d{4}-\d{2}-\d{2}$/.test(params.dateYmd)
      ? params.dateYmd
      : defaultDate.ymd;
  const dateStr = ymdToDmy(dateYmd);

  if (!config) {
    return {
      ok: false,
      configId: params.configId,
      ownerId: "",
      ownerName: "Chưa cấu hình",
      sheetTabName: "",
      dateYmd,
      dateStr,
      timeSlot: params.timeSlot,
      syncedAccounts: 0,
      syncErrors: 0,
      items: [],
      unmatchedCampaigns: [],
      error: "Không tìm thấy hồ sơ cấu hình báo cáo.",
    };
  }

  const ownerName = config.owner?.name || config.owner?.email || config.ownerId;
  const serviceRules = parseServiceRules(config.services);

  if (serviceRules.length === 0) {
    return {
      ok: false,
      configId: config.id,
      profileName: config.profileName,
      ownerId: config.ownerId,
      ownerName,
      sheetTabName: config.sheetTabName,
      branchFilter: config.branchFilter,
      dateYmd,
      dateStr,
      timeSlot: params.timeSlot,
      syncedAccounts: 0,
      syncErrors: 0,
      items: [],
      unmatchedCampaigns: [],
      error: `Hồ sơ "${config.profileName}" chưa có dịch vụ / từ khóa nào.`,
    };
  }

  const syncFromFacebook = params.syncFromFacebook !== false;
  let syncedAccounts = params.prefetchedSyncStats?.syncedAccounts ?? 0;
  let syncErrors = params.prefetchedSyncStats?.syncErrors ?? 0;
  let totalAccounts = params.prefetchedSyncStats?.totalAccounts ?? syncedAccounts + syncErrors;
  let firstError = params.prefetchedSyncStats?.firstError;
  let allCampaignItems: CampaignInsightSnapshotItem[] = [];

  if (params.prefetchedCampaigns) {
    allCampaignItems = params.prefetchedCampaigns;
  } else if (syncFromFacebook) {
    const fetched = await fetchOwnerFacebookInsightsForDate(config.ownerId, dateYmd, {
      staffKeywords: config.staffKeywords,
      branchFilter: config.branchFilter,
      assignedAdAccountIds: config.assignedAdAccountIds,
    });
    allCampaignItems = fetched.items;
    syncedAccounts = fetched.syncedAccounts;
    syncErrors = fetched.syncErrors;
    totalAccounts = fetched.totalAccounts;
    firstError = fetched.firstError;
  } else {
    const owner = await db.user.findUnique({
      where: { id: config.ownerId },
      select: { role: true },
    });
    const isAdmin = owner?.role === "ADMIN";
    const dbCampaigns = await db.campaign.findMany({
      where: isAdmin ? {} : { adAccount: { ownerId: config.ownerId } },
      include: { adAccount: { select: { id: true, fbAccountId: true, name: true, currency: true } } },
    });
    for (const c of dbCampaigns) {
      allCampaignItems.push({
        campaignId: c.id,
        campaignName: c.name,
        adAccountId: c.adAccountId,
        fbAccountId: c.adAccount.fbAccountId || c.adAccountId,
        adAccountName: c.adAccount.name,
        currency: c.adAccount.currency || "VND",
        spend: c.spend,
        messagingConversations: c.messagingConversations || 0,
        conversions: c.conversions,
      });
    }
  }

  // Không ghi đè số 0đ vào bảng nếu quá trình quét Facebook thất bại 100% (tránh mất số do Rate Limit hoặc Token hết hạn)
  if ((syncFromFacebook || params.prefetchedCampaigns) && syncedAccounts === 0) {
    const reason =
      totalAccounts === 0
        ? "Chưa tìm thấy tài khoản quảng cáo Facebook nào có Token hợp lệ. Hãy vào Cài đặt kết nối lại Facebook."
        : `Không thể lấy số liệu từ Facebook (0/${totalAccounts} TKQC thành công${
            firstError ? ` — Lỗi Meta: ${firstError}` : ""
          }). Hãy đợi 1 phút rồi thử lại hoặc kết nối lại Facebook ở trang Cài đặt.`;
    return {
      ok: false,
      configId: config.id,
      profileName: config.profileName,
      ownerId: config.ownerId,
      ownerName,
      sheetTabName: config.sheetTabName,
      branchFilter: config.branchFilter,
      dateYmd,
      dateStr,
      timeSlot: params.timeSlot,
      syncedAccounts,
      syncErrors,
      items: [],
      unmatchedCampaigns: [],
      error: reason,
    };
  }

  // Lọc chiến dịch theo cơ chế Hybrid 2 lớp:
  // - Nếu nhân sự đã gán ID Ads (assignedAdAccountIds): khớp thẳng theo ID TKQC (4-5 số cuối hoặc full act_xxx).
  //   + Nếu TKQC đó là của RIÊNG nhân sự này -> lấy 100% chiến dịch (không sợ đặt sai tên camp).
  //   + Nếu TKQC đó có >= 2 nhân sự dùng chung (VD đuôi 0589) -> kết hợp lọc thêm staffKeywords để không cộng đúp.
  // - Nếu chưa gán ID Ads -> dùng lọc theo staffKeywords & branchFilter như cũ.
  const hasAssignedIds = parseAssignedIdTokens(config.assignedAdAccountIds).length > 0;
  // Chỉ lọc theo TKQC nếu danh sách ID khớp với fbAccountId; nếu nhân sự lưu 4-5 số cuối ID BÀI QUẢNG CÁO (Ad ID)
  // thì giữ nguyên lọc chiến dịch theo staffKeywords & branchFilter, còn ID Bài QC dùng để truy tìm Meta API chia Doanh thu thực!
  const anyAccountMatchesAssigned =
    hasAssignedIds &&
    allCampaignItems.some((c) =>
      adAccountMatchesAssignedIds(c.fbAccountId, config.assignedAdAccountIds)
    );

  let otherAssignedLists: string[] = [];
  if (anyAccountMatchesAssigned) {
    const otherProfiles = await db.sheetReportConfig.findMany({
      where: {
        enabled: true,
        id: { not: config.id },
        assignedAdAccountIds: { not: "" },
      },
      select: { assignedAdAccountIds: true },
    });
    otherAssignedLists = otherProfiles.map((p) => p.assignedAdAccountIds);
  }

  const scopedCampaignItems = allCampaignItems.filter((c) => {
    if (anyAccountMatchesAssigned) {
      const inMyAccount = adAccountMatchesAssignedIds(c.fbAccountId, config.assignedAdAccountIds);
      if (!inMyAccount) return false;

      const isSharedAccount = otherAssignedLists.some((otherIds) =>
        adAccountMatchesAssignedIds(c.fbAccountId, otherIds)
      );
      if (isSharedAccount && config.staffKeywords && config.staffKeywords.trim().length > 0) {
        return campaignMatchesStaffAndBranch(c.campaignName, config.staffKeywords, config.branchFilter);
      }
      return campaignMatchesStaffAndBranch(c.campaignName, "", config.branchFilter);
    }
    return campaignMatchesStaffAndBranch(c.campaignName, config.staffKeywords, config.branchFilter);
  });

  const { items, unmatchedCampaigns } = aggregateCampaignsByServices(scopedCampaignItems, serviceRules);

  if (params.dryRun) {
    return {
      ok: true,
      configId: config.id,
      profileName: config.profileName,
      ownerId: config.ownerId,
      ownerName,
      sheetTabName: config.sheetTabName,
      branchFilter: config.branchFilter,
      dateYmd,
      dateStr,
      timeSlot: params.timeSlot,
      syncedAccounts,
      syncErrors,
      items,
      unmatchedCampaigns,
    };
  }

  // 1. Luôn lưu bảng báo cáo khung giờ vào Database của App trước (lịch sử vĩnh viễn trên AutoAds)
  const displayStaff = config.staffLabel || config.profileName || ownerName;
  const sourceVal = config.sourceLabel || "Facebook";
  const branchVal = config.branchFilter || "ALL";
  const activeServiceNames = items.map((it) => it.serviceName);
  await db.$transaction([
    db.hourlyServiceReport.deleteMany({
      where: {
        ownerId: config.ownerId,
        staffLabel: displayStaff,
        reportDate: dateYmd,
        timeSlot: params.timeSlot,
        serviceName: { notIn: activeServiceNames },
      },
    }),
    ...items.map((it) =>
      db.hourlyServiceReport.upsert({
        where: {
          ownerId_staffLabel_reportDate_timeSlot_serviceName: {
            ownerId: config.ownerId,
            staffLabel: displayStaff,
            reportDate: dateYmd,
            timeSlot: params.timeSlot,
            serviceName: it.serviceName,
          },
        },
        create: {
          ownerId: config.ownerId,
          configId: config.id,
          reportDate: dateYmd,
          source: sourceVal,
          timeSlot: params.timeSlot,
          branch: branchVal,
          serviceName: it.serviceName,
          staffLabel: displayStaff,
          msg: it.msg,
          spend: it.spend,
          purchases: it.purchases,
          matchedCampaigns: it.matchedCampaignCount,
        },
        update: {
          configId: config.id,
          source: sourceVal,
          branch: branchVal,
          msg: it.msg,
          spend: it.spend,
          purchases: it.purchases,
          matchedCampaigns: it.matchedCampaignCount,
        },
      })
    ),
  ]);

  const shouldPushToSheet =
    params.pushToSheet !== false &&
    Boolean(config.webhookUrl && config.webhookUrl.trim().startsWith("http"));

  if (!shouldPushToSheet) {
    const note =
      params.pushToSheet === false
        ? `Đã chốt & lưu ${items.length} dòng cho "${displayStaff}" (${dateStr} - ${params.timeSlot}) vào bảng trên App.`
        : `Đã chốt & lưu ${items.length} dòng cho "${displayStaff}" (${dateStr} - ${params.timeSlot}) vào App (chưa gắn link Google Sheet).`;

    await db.sheetReportConfig.update({
      where: { id: config.id },
      data: {
        lastSyncedAt: new Date(),
        lastSyncStatus: "SUCCESS",
        lastSyncMessage: note,
      },
    });

    await db.systemLog.create({
      data: {
        ownerId: config.ownerId,
        action: `Chốt báo cáo khung giờ (${params.timeSlot})`,
        target: `${displayStaff} • ${dateStr}`,
        status: "SUCCESS",
        message: note,
      },
    });

    return {
      ok: true,
      configId: config.id,
      profileName: config.profileName,
      ownerId: config.ownerId,
      ownerName,
      sheetTabName: config.sheetTabName,
      branchFilter: branchVal,
      dateYmd,
      dateStr,
      timeSlot: params.timeSlot,
      syncedAccounts,
      syncErrors,
      savedToAppCount: items.length,
      sheetSkipped: true,
      items,
      unmatchedCampaigns,
    };
  }

  try {
    const payload = {
      secret: decryptToken(config.webhookSecret) || "",
      sheetTabName: config.sheetTabName,
      appendIfMissing: config.appendIfMissing,
      items: items.map((it) => ({
        dateStr,
        timeSlot: params.timeSlot,
        serviceName: it.serviceName,
        source: sourceVal,
        staffLabel: config.staffLabel || "",
        msg: it.msg,
        spend: it.spend,
        purchases: it.purchases,
      })),
    };

    const res = await fetch(config.webhookUrl.trim(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      redirect: "follow",
    });

    const text = await res.text();
    let parsed: SheetPushResult["webhookResponse"];
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = {
        ok: false,
        error: `Apps Script trả về dữ liệu không phải JSON (HTTP ${res.status}). Hãy kiểm tra lại quyền triển khai Web App là "Bất kỳ ai (Anyone)".`,
      };
    }

    const isSuccess = Boolean(parsed?.ok);

    // Cập nhật trạng thái đã đẩy Sheet lên từng dòng HourlyServiceReport trong DB
    if (isSuccess && Array.isArray(parsed?.results)) {
      const now = new Date();
      await Promise.all(
        parsed.results.map((r) => {
          const synced = r.status === "UPDATED" || r.status === "APPENDED";
          return db.hourlyServiceReport.updateMany({
            where: {
              ownerId: config.ownerId,
              staffLabel: displayStaff,
              reportDate: dateYmd,
              timeSlot: params.timeSlot,
              serviceName: r.serviceName,
            },
            data: {
              sheetSynced: synced,
              sheetSyncedAt: synced ? now : undefined,
              sheetRowNum: typeof r.row === "number" ? r.row : null,
              sheetSyncNote: synced
                ? r.status === "UPDATED"
                  ? `Dòng ${r.row}`
                  : `Thêm #${r.row}`
                : r.message || "Chưa thấy dòng khớp",
            },
          });
        })
      );
    }

    const summaryMsg = isSuccess
      ? `Đã lưu App + đẩy Tab "${config.sheetTabName}" (${dateStr} - ${params.timeSlot}): cập nhật ${parsed?.updatedCount || 0} dòng, thêm mới ${parsed?.appendedCount || 0} dòng, không tìm thấy ${parsed?.notFoundCount || 0} dòng.`
      : parsed?.error || `Đã lưu vào App nhưng lỗi gửi Google Sheet (HTTP ${res.status})`;

    await db.sheetReportConfig.update({
      where: { id: config.id },
      data: {
        lastSyncedAt: new Date(),
        lastSyncStatus: isSuccess
          ? (parsed?.notFoundCount || 0) > 0
            ? "PARTIAL"
            : "SUCCESS"
          : "FAILED",
        lastSyncMessage: summaryMsg,
      },
    });

    await db.systemLog.create({
      data: {
        ownerId: config.ownerId,
        action: `Đẩy Google Sheet (${params.timeSlot})`,
        target: `${config.sheetTabName} • ${dateStr}`,
        status: isSuccess ? "SUCCESS" : "FAILED",
        message: summaryMsg,
      },
    });

    return {
      ok: isSuccess,
      configId: config.id,
      profileName: config.profileName,
      ownerId: config.ownerId,
      ownerName,
      sheetTabName: config.sheetTabName,
      branchFilter: branchVal,
      dateYmd,
      dateStr,
      timeSlot: params.timeSlot,
      syncedAccounts,
      syncErrors,
      savedToAppCount: items.length,
      items,
      unmatchedCampaigns,
      webhookResponse: parsed,
      error: isSuccess ? undefined : summaryMsg,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Lỗi kết nối Google Apps Script.";
    await db.sheetReportConfig.update({
      where: { id: config.id },
      data: {
        lastSyncedAt: new Date(),
        lastSyncStatus: "FAILED",
        lastSyncMessage: errMsg,
      },
    });
    return {
      ok: false,
      configId: config.id,
      profileName: config.profileName,
      ownerId: config.ownerId,
      ownerName,
      sheetTabName: config.sheetTabName,
      branchFilter: branchVal,
      dateYmd,
      dateStr,
      timeSlot: params.timeSlot,
      syncedAccounts,
      syncErrors,
      savedToAppCount: items.length,
      items,
      unmatchedCampaigns,
      error: errMsg,
    };
  }
}

/**
 * Wrapper tương thích ngược: tìm cấu hình đầu tiên của ownerId để chạy
 */
export async function pushSheetReportForOwner(params: {
  ownerId: string;
  configId?: string;
  timeSlot: SheetTimeSlot;
  dateYmd?: string;
  syncFromFacebook?: boolean;
  dryRun?: boolean;
  pushToSheet?: boolean;
}): Promise<SheetPushResult> {
  if (params.configId) {
    return pushSheetReportForConfig({ ...params, configId: params.configId });
  }
  const firstConfig = await db.sheetReportConfig.findFirst({
    where: { ownerId: params.ownerId },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (!firstConfig) {
    const defaultDate = getVietnamDateInfo(params.timeSlot === "24h" ? -1 : 0);
    const dateYmd = params.dateYmd || defaultDate.ymd;
    return {
      ok: false,
      ownerId: params.ownerId,
      ownerName: "Chưa cấu hình",
      sheetTabName: "",
      dateYmd,
      dateStr: ymdToDmy(dateYmd),
      timeSlot: params.timeSlot,
      syncedAccounts: 0,
      syncErrors: 0,
      items: [],
      unmatchedCampaigns: [],
      error: "Chưa có hồ sơ nhân sự nào được cấu hình.",
    };
  }
  return pushSheetReportForConfig({ ...params, configId: firstConfig.id });
}

/**
 * Chạy đồng loạt cho TẤT CẢ hồ sơ nhân sự đang bật:
 * Chỉ quét Facebook 1 LẦN DUY NHẤT cho mỗi ownerId rồi phân bổ cho toàn bộ hồ sơ nhân sự (siêu nhanh, chống Rate Limit!)
 */
export async function runScheduledSheetReports(
  timeSlot: SheetTimeSlot,
  dateYmd?: string,
  options?: {
    ownerId?: string;
    pushToSheet?: boolean;
    syncFromFacebook?: boolean;
    sendTelegram?: boolean;
  }
) {
  const defaultDate = getVietnamDateInfo(timeSlot === "24h" ? -1 : 0);
  const resolvedDateYmd =
    dateYmd && /^\d{4}-\d{2}-\d{2}$/.test(dateYmd) ? dateYmd : defaultDate.ymd;
  const shouldSyncFb = options?.syncFromFacebook !== false;
  const shouldSendTg = options?.sendTelegram !== false;

  const configs = await db.sheetReportConfig.findMany({
    where: {
      enabled: true,
      ...(options?.ownerId ? { ownerId: options.ownerId } : {}),
    },
    include: {
      owner: { select: { role: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  // Nếu syncFromFacebook === false (tự làm mới nhanh từ DB khi mở tab): bỏ qua gọi Meta API, chạy < 0.3 giây!
  const adminConfig = configs.find((c) => c.owner?.role === "ADMIN");
  const sharedCompanyFetch =
    shouldSyncFb && adminConfig
      ? await fetchOwnerFacebookInsightsForDate(adminConfig.ownerId, resolvedDateYmd)
      : null;

  const ownerFetchCache = new Map<
    string,
    Awaited<ReturnType<typeof fetchOwnerFacebookInsightsForDate>>
  >();

  const results: SheetPushResult[] = [];
  for (const cfg of configs) {
    if (!shouldSyncFb) {
      const res = await pushSheetReportForConfig({
        configId: cfg.id,
        timeSlot,
        dateYmd: resolvedDateYmd,
        syncFromFacebook: false,
        dryRun: false,
        pushToSheet: options?.pushToSheet !== false,
      });
      results.push(res);
      continue;
    }

    let fetched = sharedCompanyFetch;
    if (!fetched || cfg.owner?.role !== "ADMIN") {
      // Nếu là hồ sơ của USER (không phải ADMIN) thì lọc lại từ sharedCompanyFetch theo ownerId hoặc quét riêng
      if (sharedCompanyFetch && cfg.owner?.role !== "ADMIN") {
        const userAccounts = await db.adAccount.findMany({
          where: { ownerId: cfg.ownerId },
          select: { fbAccountId: true, id: true },
        });
        const allowedFbIds = new Set(
          userAccounts.map((a) => (a.fbAccountId || a.id).replace(/^act_/, ""))
        );
        fetched = {
          ...sharedCompanyFetch,
          items: sharedCompanyFetch.items.filter((it) =>
            allowedFbIds.has((it.fbAccountId || it.adAccountId).replace(/^act_/, ""))
          ),
        };
      } else {
        fetched = ownerFetchCache.get(cfg.ownerId) || null;
        if (!fetched) {
          fetched = await fetchOwnerFacebookInsightsForDate(cfg.ownerId, resolvedDateYmd);
          ownerFetchCache.set(cfg.ownerId, fetched);
        }
      }
    }

    const res = await pushSheetReportForConfig({
      configId: cfg.id,
      timeSlot,
      dateYmd: resolvedDateYmd,
      syncFromFacebook: false,
      dryRun: false,
      pushToSheet: options?.pushToSheet !== false,
      prefetchedCampaigns: fetched.items,
      prefetchedSyncStats: {
        syncedAccounts: fetched.syncedAccounts,
        syncErrors: fetched.syncErrors,
        totalAccounts: fetched.totalAccounts,
        firstError: fetched.firstError,
      },
    });
    results.push(res);
  }

  // Gửi ảnh báo cáo khung giờ 17h / 24h sang Telegram Bot cho TẤT CẢ nhân sự có dữ liệu Facebook (không loại nhân sự nào chỉ vì lỗi đẩy tab Google Sheet!)
  const telegramResults = results.filter((r) => r.items.length > 0);
  if (shouldSendTg && telegramResults.length > 0) {
    await sendHourlySummaryToTelegram({
      timeSlot,
      dateStr: ymdToDmy(resolvedDateYmd),
      results: telegramResults,
    }).catch(() => {});
  }

  return {
    success: true,
    timeSlot,
    dateYmd: resolvedDateYmd,
    dateStr: ymdToDmy(resolvedDateYmd),
    totalConfigs: configs.length,
    succeeded: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
    results,
  };
}

/**
 * Quét TRỰC TIẾP khoảng nhiều ngày (VD: 01/10/2026 -> 31/12/2026 hoặc cả năm) từ Meta Graph Batch API
 * trong 1 lượt duy nhất để khớp 100% Trình quản lý quảng cáo (không bị thiếu ngày cũ chưa lưu DB),
 * đồng thời vẫn gộp thêm Doanh thu thực / Khách đến đã đối soát trong DB.
 */
export async function buildLiveExecutiveRangeReport(params: {
  ownerId: string;
  isAdmin: boolean;
  sinceYmd: string;
  untilYmd: string;
  configId?: string; // "ALL" hoặc ID hồ sơ cụ thể
  branchFilter?: string; // "all" | "HN" | "HCM"
}) {
  const { ownerId, isAdmin, sinceYmd, untilYmd, configId, branchFilter } = params;

  const configs = await db.sheetReportConfig.findMany({
    where: {
      enabled: true,
      ...(isAdmin ? {} : { ownerId }),
      ...(configId && configId !== "ALL" ? { id: configId } : {}),
      ...(branchFilter && branchFilter !== "all" ? { branchFilter } : {}),
    },
    include: {
      owner: { select: { name: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  if (configs.length === 0) {
    return {
      ok: false,
      error: "Chưa có hồ sơ nhân sự nào khớp bộ lọc để quét.",
      entries: [],
      syncedAccounts: 0,
      totalAccounts: 0,
      profileCount: 0,
    };
  }

  // Quét 1 phát duy nhất toàn bộ khoảng sinceYmd -> untilYmd qua Meta Graph Batch API (luôn dùng ownerId của phiên đăng nhập để đảm bảo quyền ADMIN quét đủ mọi TKQC)
  const fetched = await fetchOwnerFacebookInsightsForDate(
    ownerId,
    sinceYmd,
    undefined,
    untilYmd
  );

  if (fetched.syncedAccounts === 0) {
    return {
      ok: false,
      error:
        fetched.firstError ||
        `Không thể kéo số liệu từ Meta API (0/${fetched.totalAccounts} TKQC thành công).`,
      entries: [],
      syncedAccounts: 0,
      totalAccounts: fetched.totalAccounts,
      profileCount: configs.length,
    };
  }

  // Kéo thêm tổng actualVisits & actualRevenue đã nhập/đối soát trong DB trong khoảng ngày này
  const dbActuals = await db.hourlyServiceReport.findMany({
    where: {
      reportDate: { gte: sinceYmd, lte: untilYmd },
      ...(isAdmin ? {} : { ownerId }),
      OR: [{ actualVisits: { gt: 0 } }, { actualRevenue: { gt: 0 } }],
    },
    select: {
      staffLabel: true,
      serviceName: true,
      actualVisits: true,
      actualRevenue: true,
    },
  });

  const actualMap = new Map<string, { visits: number; revenue: number }>();
  for (const r of dbActuals) {
    const key = `${r.staffLabel.trim().toLowerCase()}||${r.serviceName.trim().toLowerCase()}`;
    const cur = actualMap.get(key) || { visits: 0, revenue: 0 };
    cur.visits += r.actualVisits || 0;
    cur.revenue += r.actualRevenue || 0;
    actualMap.set(key, cur);
  }

  const entries: Array<{
    id: string;
    ownerId: string;
    configId: string;
    reportDate: string;
    source: string;
    timeSlot: string;
    branch: string;
    serviceName: string;
    staffLabel: string;
    msg: number;
    spend: number;
    purchases: number;
    actualVisits: number;
    actualRevenue: number;
    matchedCampaigns: number;
    sheetSynced: boolean;
    owner?: { name: string | null } | null;
  }> = [];

  for (const cfg of configs) {
    const serviceRules = parseServiceRules(cfg.services);
    if (serviceRules.length === 0) continue;

    const scoped = fetched.items.filter((c) =>
      campaignMatchesStaffAndBranch(c.campaignName, cfg.staffKeywords, cfg.branchFilter)
    );
    const { items } = aggregateCampaignsByServices(scoped, serviceRules);
    const displayStaff = cfg.staffLabel || cfg.profileName || cfg.owner?.name || "Chưa gắn tên";

    for (const it of items) {
      if (it.spend <= 0 && it.msg <= 0 && it.purchases <= 0) continue;
      const actKey = `${displayStaff.trim().toLowerCase()}||${it.serviceName.trim().toLowerCase()}`;
      const act = actualMap.get(actKey);

      entries.push({
        id: `live_${cfg.id}_${it.serviceName}`,
        ownerId: cfg.ownerId,
        configId: cfg.id,
        reportDate: untilYmd,
        source: cfg.sourceLabel || "Facebook",
        timeSlot: "24h",
        branch: cfg.branchFilter || "ALL",
        serviceName: it.serviceName,
        staffLabel: displayStaff,
        msg: it.msg,
        spend: it.spend,
        purchases: it.purchases,
        actualVisits: act?.visits || 0,
        actualRevenue: act?.revenue || 0,
        matchedCampaigns: it.matchedCampaignNames.length,
        sheetSynced: false,
        owner: cfg.owner,
      });
    }
  }

  return {
    ok: true,
    entries,
    syncedAccounts: fetched.syncedAccounts,
    syncErrors: fetched.syncErrors,
    firstError: fetched.firstError,
    totalAccounts: fetched.totalAccounts,
    profileCount: configs.length,
  };
}
