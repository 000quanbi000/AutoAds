import { db } from "./db";
import { decryptToken, redactSecrets } from "./crypto";

export const FB_GRAPH_VERSION = "v20.0";

// Danh sách tiền tệ không có phần thập phân trên Facebook Marketing API (không nhân/chia 100)
const ZERO_DECIMAL_CURRENCIES = new Set([
  "VND",
  "JPY",
  "KRW",
  "TWD",
  "CLP",
  "IDR",
  "PYG",
  "UGX",
  "VUV",
  "XAF",
  "XOF",
  "XPF",
]);

export function fromFbBudget(rawBudget: string | number | undefined | null, currency = "VND"): number {
  if (!rawBudget) return 0;
  const parsed = typeof rawBudget === "number" ? rawBudget : parseFloat(rawBudget);
  if (Number.isNaN(parsed)) return 0;
  const divisor = ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase()) ? 1 : 100;
  return parsed / divisor;
}

export function toFbBudget(budget: number, currency = "VND"): number {
  const multiplier = ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase()) ? 1 : 100;
  return Math.round(budget * multiplier);
}

export interface DiscoveredFbAdAccount {
  fbAccountId: string; // act_xxx
  name: string;
  status: "ACTIVE" | "PAUSED";
  accountStatusCode: number;
  currency: string;
  balance: number;
  amountSpent: number;
}

/**
 * Xác thực Access Token và tự động quét TOÀN BỘ tài khoản quảng cáo Facebook (hỗ trợ phân trang > 50/100 TK)
 */
export async function verifyAndDiscoverFacebookAdAccounts(plainAccessToken: string): Promise<{
  ok: boolean;
  user?: { id: string; name: string };
  accounts: DiscoveredFbAdAccount[];
  error?: string;
}> {
  try {
    const token = plainAccessToken.trim();
    if (!token) {
      return { ok: false, accounts: [], error: "Vui lòng nhập Facebook Access Token." };
    }

    const bearerHeaders = { Authorization: `Bearer ${token}` };
    const meRes = await fetch(
      `https://graph.facebook.com/${FB_GRAPH_VERSION}/me?fields=id,name`,
      { headers: bearerHeaders }
    );
    const meData = await meRes.json();
    if (!meRes.ok || meData.error) {
      return {
        ok: false,
        accounts: [],
        error: meData?.error?.message || "Access Token không hợp lệ hoặc đã hết hạn.",
      };
    }

    const rawAccounts: Array<{
      id: string;
      account_id?: string;
      name?: string;
      account_status?: number;
      currency?: string;
      balance?: string;
      amount_spent?: string;
    }> = [];

    let nextUrl: string | null =
      `https://graph.facebook.com/${FB_GRAPH_VERSION}/me/adaccounts` +
      `?fields=id,account_id,name,account_status,currency,balance,amount_spent&limit=100`;

    let pageGuard = 0;
    while (nextUrl && pageGuard < 10) {
      pageGuard++;
      const accRes: Response = await fetch(nextUrl, { headers: bearerHeaders });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const accData: any = await accRes.json();
      if (!accRes.ok || accData.error) {
        if (rawAccounts.length === 0) {
          return {
            ok: false,
            user: { id: meData.id, name: meData.name },
            accounts: [],
            error:
              accData?.error?.message ||
              "Token thiếu quyền ads_read / ads_management để đọc danh sách tài khoản quảng cáo.",
          };
        }
        break;
      }

      if (Array.isArray(accData.data)) {
        rawAccounts.push(...accData.data);
      }
      nextUrl = accData?.paging?.next || null;
    }

    // Quét thêm tài khoản thuộc Business Manager (owned_ad_accounts & client_ad_accounts) để không bỏ sót tài khoản nào
    try {
      const bizRes = await fetch(
        `https://graph.facebook.com/${FB_GRAPH_VERSION}/me/businesses?fields=id,name&limit=50`,
        { headers: bearerHeaders }
      );
      if (bizRes.ok) {
        const bizData = await bizRes.json();
        const businesses: Array<{ id: string }> = Array.isArray(bizData.data) ? bizData.data : [];

        for (const biz of businesses) {
          for (const edge of ["owned_ad_accounts", "client_ad_accounts"]) {
            let bizAccUrl: string | null =
              `https://graph.facebook.com/${FB_GRAPH_VERSION}/${biz.id}/${edge}` +
              `?fields=id,account_id,name,account_status,currency,balance,amount_spent&limit=100`;

            let bizGuard = 0;
            while (bizAccUrl && bizGuard < 10) {
              bizGuard++;
              const r: Response = await fetch(bizAccUrl, { headers: bearerHeaders });
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const d: any = await r.json().catch(() => ({}));
              if (!r.ok || d.error) break;
              if (Array.isArray(d.data)) {
                rawAccounts.push(...d.data);
              }
              bizAccUrl = d?.paging?.next || null;
            }
          }
        }
      }
    } catch {
      // Nếu token không có quyền business_management thì bỏ qua, vẫn giữ đủ kết quả từ /me/adaccounts
    }

    // Khử trùng lặp theo fbAccountId (act_xxx)
    const dedupedMap = new Map<string, DiscoveredFbAdAccount>();
    for (const acc of rawAccounts) {
      const fbId = acc.id.startsWith("act_") ? acc.id : `act_${acc.account_id || acc.id}`;
      if (dedupedMap.has(fbId)) continue;
      const currency = (acc.currency || "VND").toUpperCase();
      const statusCode = Number(acc.account_status ?? 1);
      // 1 = ACTIVE, 3 = UNSETTLED (đang nợ ngưỡng nhưng vẫn chạy), 9 = IN_GRACE_PERIOD
      const isRunningAccount = statusCode === 1 || statusCode === 3 || statusCode === 9;
      dedupedMap.set(fbId, {
        fbAccountId: fbId,
        name: acc.name || `Ad Account ${acc.account_id || acc.id}`,
        status: isRunningAccount ? "ACTIVE" : "PAUSED",
        accountStatusCode: statusCode,
        currency,
        balance: fromFbBudget(acc.balance, currency),
        amountSpent: fromFbBudget(acc.amount_spent, currency),
      });
    }

    const accounts: DiscoveredFbAdAccount[] = Array.from(dedupedMap.values());

    return {
      ok: true,
      user: { id: meData.id, name: meData.name },
      accounts,
    };
  } catch (error) {
    return {
      ok: false,
      accounts: [],
      error: error instanceof Error ? error.message : "Lỗi kết nối tới Facebook Graph API.",
    };
  }
}

/**
 * Đổi Short-lived User Token từ OAuth sang Long-lived Token (~60 ngày).
 */
export async function exchangeForLongLivedToken(shortLivedToken: string): Promise<{
  accessToken: string;
  expiresIn?: number;
}> {
  const appId = process.env.FACEBOOK_APP_ID;
  const appSecret = process.env.FACEBOOK_APP_SECRET;
  if (!appId || !appSecret) {
    return { accessToken: shortLivedToken };
  }

  try {
    const url =
      `https://graph.facebook.com/${FB_GRAPH_VERSION}/oauth/access_token` +
      `?grant_type=fb_exchange_token` +
      `&client_id=${encodeURIComponent(appId)}` +
      `&client_secret=${encodeURIComponent(appSecret)}` +
      `&fb_exchange_token=${encodeURIComponent(shortLivedToken)}`;

    const res = await fetch(url);
    const data = await res.json();
    if (res.ok && data.access_token) {
      return {
        accessToken: data.access_token,
        expiresIn: data.expires_in,
      };
    }
  } catch (error) {
    console.warn("[FB OAuth] Không thể đổi sang Long-lived Token, giữ lại token hiện tại:", error);
  }
  return { accessToken: shortLivedToken };
}

export type FbDatePreset =
  | "today"
  | "yesterday"
  | "last_7d"
  | "last_30d"
  | "this_month"
  | "maximum";

const ALLOWED_DATE_PRESETS = new Set<FbDatePreset>([
  "today",
  "yesterday",
  "last_7d",
  "last_30d",
  "this_month",
  "maximum",
]);

export interface FbSyncOptions {
  datePreset?: FbDatePreset;
  since?: string; // YYYY-MM-DD
  until?: string; // YYYY-MM-DD
  includeActiveZeroSpend?: boolean;
  skipIfSyncedWithinMs?: number; // Bỏ qua TKQC vừa đồng bộ trong khoảng thời gian này (chống bão auto-sync)
}

const META_RATE_LIMIT_CODES = new Set([4, 17, 32, 613, 80004]);

/**
 * Đọc phần trăm tải hạn mức từ Meta Response Headers (X-Business-Use-Case-Usage, X-Ad-Account-Usage, X-App-Usage)
 * để tự động giảm tốc thông minh chỉ khi sắp chạm ngưỡng Rate Limit (>= 75%).
 */
function parseMetaUsagePct(headers: Headers): number {
  let maxPct = 0;

  const inspectObj = (obj: unknown) => {
    if (!obj || typeof obj !== "object") return;
    if (Array.isArray(obj)) {
      for (const item of obj) inspectObj(item);
      return;
    }
    const rec = obj as Record<string, unknown>;
    for (const key of ["call_count", "total_cputime", "total_time", "acc_id_util_pct"]) {
      const val = Number(rec[key]);
      if (Number.isFinite(val) && val > maxPct) maxPct = val;
    }
    for (const v of Object.values(rec)) {
      if (v && typeof v === "object") inspectObj(v);
    }
  };

  for (const headerName of [
    "x-business-use-case-usage",
    "x-ad-account-usage",
    "x-app-usage",
  ]) {
    const raw = headers.get(headerName);
    if (!raw) continue;
    try {
      inspectObj(JSON.parse(raw));
    } catch {
      // ignore malformed header
    }
  }

  return maxPct;
}

async function adaptiveThrottleIfNeeded(headers: Headers) {
  const usagePct = parseMetaUsagePct(headers);
  if (usagePct >= 90) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
  } else if (usagePct >= 75) {
    await new Promise((resolve) => setTimeout(resolve, 1200));
  }
}

async function fetchMetaJsonWithRetry(
  url: string,
  maxRetries = 2,
  bearerToken?: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<{ ok: boolean; status: number; data: any; usagePct?: number }> {
  const fetchInit: RequestInit | undefined = bearerToken
    ? { headers: { Authorization: `Bearer ${bearerToken}` } }
    : undefined;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const res = await fetch(url, fetchInit);
    const usagePct = parseMetaUsagePct(res.headers);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any = await res.json().catch(() => ({}));
    const errCode = Number(data?.error?.code ?? 0);

    if (res.ok && !data?.error) {
      return { ok: true, status: res.status, data, usagePct };
    }

    const isRateLimit = res.status === 429 || META_RATE_LIMIT_CODES.has(errCode);
    if (isRateLimit && attempt < maxRetries) {
      const delayMs = 1500 * (attempt + 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      continue;
    }

    return { ok: false, status: res.status, data, usagePct };
  }
  return { ok: false, status: 500, data: { error: { message: "Vượt quá số lần thử lại Meta API" } } };
}

interface MetaBatchSubResponse {
  ok: boolean;
  code: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any;
  isRateLimit?: boolean;
}

/**
 * Gửi tối đa 25–50 GET request cùng lúc trong DUY NHẤT 1 HTTP POST tới Meta Graph Batch API
 * (https://graph.facebook.com/v20.0/) — giảm 80-90% độ trễ TCP/TLS handshake khi quét hàng chục TKQC.
 */
async function executeMetaBatchGet(
  plainToken: string,
  relativeUrls: string[],
  maxRetries = 2
): Promise<{ ok: boolean; responses: MetaBatchSubResponse[]; error?: string }> {
  if (relativeUrls.length === 0) return { ok: true, responses: [] };

  const batchPayload = relativeUrls.map((relative_url) => ({
    method: "GET",
    relative_url,
  }));

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const form = new URLSearchParams();
    form.set("access_token", plainToken);
    form.set("include_headers", "false");
    form.set("batch", JSON.stringify(batchPayload));

    const res = await fetch(`https://graph.facebook.com/${FB_GRAPH_VERSION}/`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const raw: any = await res.json().catch(() => null);

    if (res.ok && Array.isArray(raw)) {
      await adaptiveThrottleIfNeeded(res.headers);
      const responses: MetaBatchSubResponse[] = raw.map((item) => {
        if (!item || typeof item !== "object") {
          return { ok: false, code: 500, data: { error: { message: "Phản hồi batch rỗng" } } };
        }
        const code = Number(item.code ?? 500);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let parsedBody: any = {};
        if (typeof item.body === "string") {
          try {
            parsedBody = JSON.parse(item.body);
          } catch {
            parsedBody = { raw: item.body };
          }
        } else if (item.body && typeof item.body === "object") {
          parsedBody = item.body;
        }
        const errCode = Number(parsedBody?.error?.code ?? 0);
        const isRateLimit = code === 429 || META_RATE_LIMIT_CODES.has(errCode);
        const ok = code >= 200 && code < 300 && !parsedBody?.error;
        return { ok, code, data: parsedBody, isRateLimit };
      });

      return { ok: true, responses };
    }

    const topErrCode = Number(raw?.error?.code ?? 0);
    const isRateLimit = res.status === 429 || META_RATE_LIMIT_CODES.has(topErrCode);
    if ((isRateLimit || res.status >= 500) && attempt < maxRetries) {
      await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
      continue;
    }

    return {
      ok: false,
      responses: [],
      error: raw?.error?.message || `Meta Batch API HTTP ${res.status}`,
    };
  }

  return { ok: false, responses: [], error: "Vượt quá số lần thử lại Meta Batch API" };
}

interface RawInsightRow {
  campaign_id: string;
  campaign_name?: string;
  spend?: string;
  impressions?: string;
  clicks?: string;
  frequency?: string;
  ctr?: string;
  cpm?: string;
  actions?: Array<{ action_type?: string; value?: string }>;
  action_values?: Array<{ action_type?: string; value?: string }>;
}

/**
 * Đồng bộ chiến dịch chuẩn 100% Trình quản lý quảng cáo bằng endpoint `/insights?level=campaign`
 * (có phân trang paging.next, reset số cũ trước khi ghi, và ghi DB theo lô transaction).
 */
export async function syncFacebookCampaignsDetailed(
  adAccountId: string,
  datePresetOrOptions: FbDatePreset | FbSyncOptions = "today"
): Promise<{
  ok: boolean;
  syncedCount: number;
  totalSpend?: number;
  error?: string;
}> {
  try {
    const opts: FbSyncOptions =
      typeof datePresetOrOptions === "string"
        ? { datePreset: datePresetOrOptions }
        : datePresetOrOptions || {};

    const safePreset: FbDatePreset =
      opts.datePreset && ALLOWED_DATE_PRESETS.has(opts.datePreset) ? opts.datePreset : "today";
    const hasCustomRange = Boolean(
      opts.since &&
        opts.until &&
        /^\d{4}-\d{2}-\d{2}$/.test(opts.since) &&
        /^\d{4}-\d{2}-\d{2}$/.test(opts.until)
    );

    const account = await db.adAccount.findUnique({
      where: { id: adAccountId },
    });

    if (!account || !account.fbAccountId || !account.accessToken) {
      return {
        ok: false,
        syncedCount: 0,
        error: "Tài khoản BM chưa cấu hình fbAccountId (act_xxx) hoặc Access Token.",
      };
    }

    const accessToken = decryptToken(account.accessToken);
    if (!accessToken) {
      return {
        ok: false,
        syncedCount: 0,
        error: "Không thể giải mã Access Token. Hãy kết nối lại Facebook.",
      };
    }

    const fbAccountId = account.fbAccountId.startsWith("act_")
      ? account.fbAccountId
      : `act_${account.fbAccountId}`;
    const currency = account.currency || "VND";

    // 1. Tạo URL cho `/insights?level=campaign` (chỉ trả về các chiến dịch có phát sinh dữ liệu trong kỳ -> siêu nhanh & khớp 100% tổng chi tiêu)
    const timeQuery = hasCustomRange
      ? `time_range=${encodeURIComponent(JSON.stringify({ since: opts.since, until: opts.until }))}`
      : `date_preset=${encodeURIComponent(safePreset)}`;

    const insightsFields =
      "campaign_id,campaign_name,spend,impressions,clicks,frequency,ctr,cpm,actions,action_values";
    const firstInsightsUrl =
      `https://graph.facebook.com/${FB_GRAPH_VERSION}/${fbAccountId}/insights` +
      `?level=campaign&${timeQuery}&use_unified_attribution_setting=true` +
      `&fields=${encodeURIComponent(insightsFields)}&limit=1000`;

    // Truyền Token qua Authorization Bearer Header, không đưa lên URL
    const firstInsights = await fetchMetaJsonWithRetry(firstInsightsUrl, 2, accessToken);
    if (!firstInsights.ok) {
      return {
        ok: false,
        syncedCount: 0,
        error:
          firstInsights.data?.error?.message ||
          `Lỗi Facebook Insights API (HTTP ${firstInsights.status})`,
      };
    }

    const firstInsightsData = firstInsights.data;

    // Gom tất cả các trang insights (nếu tài khoản có > 500 chiến dịch phát sinh chi tiêu)
    const allInsightRows: RawInsightRow[] = Array.isArray(firstInsightsData.data)
      ? [...firstInsightsData.data]
      : [];

    let nextInsightsUrl: string | null = firstInsightsData?.paging?.next || null;
    let pageGuard = 0;
    while (nextInsightsUrl && pageGuard < 10) {
      pageGuard++;
      const pageRes = await fetchMetaJsonWithRetry(nextInsightsUrl);
      if (!pageRes.ok) break;
      if (Array.isArray(pageRes.data?.data)) {
        allInsightRows.push(...pageRes.data.data);
      }
      nextInsightsUrl = pageRes.data?.paging?.next || null;
    }

    // Chỉ gọi thêm /campaigns khi được yêu cầu cụ thể (sync đơn lẻ), bỏ qua khi quét hàng loạt 46 TK để tránh Rate Limit
    const activeMap = new Map<string, { name: string; budget: number }>();
    if (opts.includeActiveZeroSpend) {
      const activeCampsUrl =
        `https://graph.facebook.com/${FB_GRAPH_VERSION}/${fbAccountId}/campaigns` +
        `?fields=id,name,status,daily_budget&effective_status=${encodeURIComponent(
          JSON.stringify(["ACTIVE"])
        )}&limit=500`;
      const activeRes = await fetchMetaJsonWithRetry(activeCampsUrl, 1, accessToken);
      if (activeRes.ok && Array.isArray(activeRes.data?.data)) {
        for (const c of activeRes.data.data) {
          activeMap.set(c.id, {
            name: c.name,
            budget: fromFbBudget(c.daily_budget, currency),
          });
        }
      }
    }

    // Gộp dữ liệu: ưu tiên mọi chiến dịch có trong Insights + thêm các chiến dịch đang ACTIVE (dù chưa kịp tiêu tiền)
    const fallbackOrderValue = Number(process.env.DEFAULT_ORDER_VALUE_VND || 120000);
    const mergedMap = new Map<
      string,
      {
        id: string;
        name: string;
        status: "ACTIVE" | "PAUSED";
        budget: number;
        spend: number;
        impressions: number;
        clicks: number;
        messagingConversations: number;
        conversions: number;
        revenue: number;
        cpa: number;
        roas: number;
        frequency: number;
        ctr: number;
        cpm: number;
      }
    >();

    let totalAccountSpend = 0;

    for (const row of allInsightRows) {
      if (!row.campaign_id) continue;
      const spend = parseFloat(row.spend || "0") || 0;
      const clicks = parseInt(row.clicks || "0", 10) || 0;
      const impressions = parseInt(row.impressions || "0", 10) || 0;
      totalAccountSpend += spend;

      const actions = row.actions || [];
      const messagingAction =
        actions.find((a) => a.action_type === "onsite_conversion.messaging_conversation_started_7d") ||
        actions.find((a) => a.action_type === "messaging_conversation_started_7d");
      const messagingConversations = messagingAction
        ? parseInt(messagingAction.value || "0", 10) || 0
        : 0;

      const checkoutAction =
        actions.find((a) => a.action_type === "omni_initiated_checkout") ||
        actions.find((a) => a.action_type === "initiate_checkout") ||
        actions.find((a) => a.action_type === "offsite_conversion.fb_pixel_initiate_checkout") ||
        actions.find((a) => a.action_type === "onsite_conversion.initiate_checkout") ||
        actions.find((a) => a.action_type === "app_custom_event.fb_mobile_initiated_checkout");
      const conversions = checkoutAction ? parseInt(checkoutAction.value || "0", 10) || 0 : 0;

      const actionValues = row.action_values || [];
      const purchaseValueEntry =
        actionValues.find((a) => a.action_type === "omni_initiated_checkout") ||
        actionValues.find((a) => a.action_type === "initiate_checkout") ||
        actionValues.find((a) => a.action_type === "offsite_conversion.fb_pixel_initiate_checkout") ||
        actionValues.find((a) => a.action_type === "onsite_conversion.initiate_checkout") ||
        actionValues.find((a) => a.action_type === "omni_purchase") ||
        actionValues.find((a) => a.action_type === "purchase");
      const revenue = purchaseValueEntry?.value
        ? parseFloat(purchaseValueEntry.value)
        : conversions * fallbackOrderValue;

      const cpa = conversions > 0 ? Math.round(spend / conversions) : 0;
      const roas = spend > 0 ? parseFloat((revenue / spend).toFixed(2)) : 0;
      const frequency = parseFloat(row.frequency || "0") || 0;
      const ctr = parseFloat(row.ctr || "0") || 0;
      const cpm = parseFloat(row.cpm || "0") || 0;

      const activeMeta = activeMap.get(row.campaign_id);
      mergedMap.set(row.campaign_id, {
        id: row.campaign_id,
        name: row.campaign_name || activeMeta?.name || `Campaign ${row.campaign_id}`,
        status: activeMeta || spend > 0 ? "ACTIVE" : "PAUSED",
        budget: activeMeta?.budget || 0,
        spend,
        impressions,
        clicks,
        messagingConversations,
        conversions,
        revenue,
        cpa,
        roas,
        frequency,
        ctr,
        cpm,
      });
    }

    // Thêm các chiến dịch đang ACTIVE nhưng chưa phát sinh spend trong khung ngày
    for (const [campId, meta] of activeMap.entries()) {
      if (!mergedMap.has(campId)) {
        mergedMap.set(campId, {
          id: campId,
          name: meta.name,
          status: "ACTIVE",
          budget: meta.budget,
          spend: 0,
          impressions: 0,
          clicks: 0,
          messagingConversations: 0,
          conversions: 0,
          revenue: 0,
          cpa: 0,
          roas: 0,
          frequency: 0,
          ctr: 0,
          cpm: 0,
        });
      }
    }

    const items = Array.from(mergedMap.values());

    // 3. Xóa các bản ghi chiến dịch kiểu cũ (chưa gắn tiền tố adAccountId_) thuộc tài khoản này để tránh trùng lặp,
    // và reset sạch số liệu cũ trước khi ghi số mới của khung ngày vừa chọn.
    await db.campaign.deleteMany({
      where: {
        adAccountId: account.id,
        NOT: { id: { startsWith: `${account.id}_` } },
      },
    });

    await db.campaign.updateMany({
      where: { adAccountId: account.id },
      data: {
        status: "PAUSED",
        spend: 0,
        impressions: 0,
        clicks: 0,
        messagingConversations: 0,
        conversions: 0,
        revenue: 0,
        cpa: 0,
        roas: 0,
        frequency: 0,
        ctr: 0,
        cpm: 0,
      },
    });

    // 4. Ghi DB theo lô nhỏ trong transaction (dùng khóa `${account.id}_${fbCampaignId}` để không bao giờ bị nhân sự khác ghi đè khi dùng chung 1 TK quảng cáo!)
    const CHUNK_SIZE = 50;
    for (let i = 0; i < items.length; i += CHUNK_SIZE) {
      const chunk = items.slice(i, i + CHUNK_SIZE);
      await db.$transaction(
        chunk.map((item) => {
          const scopedId = `${account.id}_${item.id}`;
          return db.campaign.upsert({
            where: { id: scopedId },
            update: {
              adAccountId: account.id,
              name: item.name,
              status: item.status,
              budget: item.budget > 0 ? item.budget : undefined,
              spend: item.spend,
              impressions: item.impressions,
              clicks: item.clicks,
              messagingConversations: item.messagingConversations,
              conversions: item.conversions,
              revenue: item.revenue,
              cpa: item.cpa,
              roas: item.roas,
              frequency: item.frequency,
              ctr: item.ctr,
              cpm: item.cpm,
            },
            create: {
              id: scopedId,
              adAccountId: account.id,
              name: item.name,
              status: item.status,
              budgetType: "CBO",
              budget: item.budget,
              spend: item.spend,
              impressions: item.impressions,
              clicks: item.clicks,
              messagingConversations: item.messagingConversations,
              conversions: item.conversions,
              revenue: item.revenue,
              cpa: item.cpa,
              roas: item.roas,
              frequency: item.frequency,
              ctr: item.ctr,
              cpm: item.cpm,
            },
          });
        })
      );
    }

    return {
      ok: true,
      syncedCount: items.length,
      totalSpend: Math.round(totalAccountSpend),
    };
  } catch (error) {
    console.error("[FB Sync] Lỗi đồng bộ chiến dịch Facebook:", redactSecrets(error));
    return {
      ok: false,
      syncedCount: 0,
      error: redactSecrets(error) || "Lỗi đồng bộ chiến dịch Facebook.",
    };
  }
}

export async function syncFacebookCampaigns(adAccountId: string): Promise<boolean> {
  const result = await syncFacebookCampaignsDetailed(adAccountId);
  return result.ok;
}

interface ParsedSyncedCampaignItem {
  id: string;
  name: string;
  status: "ACTIVE" | "PAUSED";
  budget: number;
  spend: number;
  impressions: number;
  clicks: number;
  messagingConversations: number;
  conversions: number;
  revenue: number;
  cpa: number;
  roas: number;
  frequency: number;
  ctr: number;
  cpm: number;
}

function parseRawInsightRowsForSync(
  allInsightRows: RawInsightRow[],
  fallbackOrderValue: number
): { items: ParsedSyncedCampaignItem[]; totalSpend: number } {
  const mergedMap = new Map<string, ParsedSyncedCampaignItem>();
  let totalAccountSpend = 0;

  for (const row of allInsightRows) {
    if (!row.campaign_id) continue;
    const spend = parseFloat(row.spend || "0") || 0;
    const clicks = parseInt(row.clicks || "0", 10) || 0;
    const impressions = parseInt(row.impressions || "0", 10) || 0;
    totalAccountSpend += spend;

    const actions = row.actions || [];
    const messagingAction =
      actions.find((a) => a.action_type === "onsite_conversion.messaging_conversation_started_7d") ||
      actions.find((a) => a.action_type === "messaging_conversation_started_7d");
    const messagingConversations = messagingAction
      ? parseInt(messagingAction.value || "0", 10) || 0
      : 0;

    const checkoutAction =
      actions.find((a) => a.action_type === "omni_initiated_checkout") ||
      actions.find((a) => a.action_type === "initiate_checkout") ||
      actions.find((a) => a.action_type === "offsite_conversion.fb_pixel_initiate_checkout") ||
      actions.find((a) => a.action_type === "onsite_conversion.initiate_checkout") ||
      actions.find((a) => a.action_type === "app_custom_event.fb_mobile_initiated_checkout");
    const conversions = checkoutAction ? parseInt(checkoutAction.value || "0", 10) || 0 : 0;

    const actionValues = row.action_values || [];
    const purchaseValueEntry =
      actionValues.find((a) => a.action_type === "omni_initiated_checkout") ||
      actionValues.find((a) => a.action_type === "initiate_checkout") ||
      actionValues.find((a) => a.action_type === "offsite_conversion.fb_pixel_initiate_checkout") ||
      actionValues.find((a) => a.action_type === "onsite_conversion.initiate_checkout") ||
      actionValues.find((a) => a.action_type === "omni_purchase") ||
      actionValues.find((a) => a.action_type === "purchase");
    const revenue = purchaseValueEntry?.value
      ? parseFloat(purchaseValueEntry.value)
      : conversions * fallbackOrderValue;

    const cpa = conversions > 0 ? Math.round(spend / conversions) : 0;
    const roas = spend > 0 ? parseFloat((revenue / spend).toFixed(2)) : 0;
    const frequency = parseFloat(row.frequency || "0") || 0;
    const ctr = parseFloat(row.ctr || "0") || 0;
    const cpm = parseFloat(row.cpm || "0") || 0;

    mergedMap.set(row.campaign_id, {
      id: row.campaign_id,
      name: row.campaign_name || `Campaign ${row.campaign_id}`,
      status: spend > 0 ? "ACTIVE" : "PAUSED",
      budget: 0,
      spend,
      impressions,
      clicks,
      messagingConversations,
      conversions,
      revenue,
      cpa,
      roas,
      frequency,
      ctr,
      cpm,
    });
  }

  return { items: Array.from(mergedMap.values()), totalSpend: totalAccountSpend };
}

async function persistAccountCampaignsToDb(accountId: string, items: ParsedSyncedCampaignItem[]) {
  await db.campaign.deleteMany({
    where: {
      adAccountId: accountId,
      NOT: { id: { startsWith: `${accountId}_` } },
    },
  });

  await db.campaign.updateMany({
    where: { adAccountId: accountId },
    data: {
      status: "PAUSED",
      spend: 0,
      impressions: 0,
      clicks: 0,
      messagingConversations: 0,
      conversions: 0,
      revenue: 0,
      cpa: 0,
      roas: 0,
      frequency: 0,
      ctr: 0,
      cpm: 0,
    },
  });

  const CHUNK_SIZE = 50;
  for (let i = 0; i < items.length; i += CHUNK_SIZE) {
    const chunk = items.slice(i, i + CHUNK_SIZE);
    await db.$transaction(
      chunk.map((item) => {
        const scopedId = `${accountId}_${item.id}`;
        return db.campaign.upsert({
          where: { id: scopedId },
          update: {
            adAccountId: accountId,
            name: item.name,
            status: item.status,
            budget: item.budget > 0 ? item.budget : undefined,
            spend: item.spend,
            impressions: item.impressions,
            clicks: item.clicks,
            messagingConversations: item.messagingConversations,
            conversions: item.conversions,
            revenue: item.revenue,
            cpa: item.cpa,
            roas: item.roas,
            frequency: item.frequency,
            ctr: item.ctr,
            cpm: item.cpm,
          },
          create: {
            id: scopedId,
            adAccountId: accountId,
            name: item.name,
            status: item.status,
            budgetType: "CBO",
            budget: item.budget,
            spend: item.spend,
            impressions: item.impressions,
            clicks: item.clicks,
            messagingConversations: item.messagingConversations,
            conversions: item.conversions,
            revenue: item.revenue,
            cpa: item.cpa,
            roas: item.roas,
            frequency: item.frequency,
            ctr: item.ctr,
            cpm: item.cpm,
          },
        });
      })
    );
  }
  await db.adAccount
    .update({
      where: { id: accountId },
      data: { lastSyncedAt: new Date(), lastSyncError: null },
    })
    .catch(() => {});
}

/**
 * Đồng bộ hàng loạt nhiều tài khoản quảng cáo bằng Meta Graph Batch API
 * (gom tới 20 TKQC vào 1 HTTP POST duy nhất + lọc spend > 0 trên server Meta + tự điều tốc theo header Usage).
 */
export async function syncFacebookCampaignsBatch(
  adAccountIds: string[],
  datePresetOrOptions: FbDatePreset | FbSyncOptions = "today"
): Promise<{
  syncedAccounts: number;
  totalCampaigns: number;
  errors: string[];
}> {
  if (adAccountIds.length === 0) {
    return { syncedAccounts: 0, totalCampaigns: 0, errors: [] };
  }

  const opts: FbSyncOptions =
    typeof datePresetOrOptions === "string"
      ? { datePreset: datePresetOrOptions }
      : datePresetOrOptions || {};

  const safePreset: FbDatePreset =
    opts.datePreset && ALLOWED_DATE_PRESETS.has(opts.datePreset) ? opts.datePreset : "today";
  const hasCustomRange = Boolean(
    opts.since &&
      opts.until &&
      /^\d{4}-\d{2}-\d{2}$/.test(opts.since) &&
      /^\d{4}-\d{2}-\d{2}$/.test(opts.until)
  );

  const accounts = await db.adAccount.findMany({
    where: {
      id: { in: adAccountIds },
      fbAccountId: { not: null },
      accessToken: { not: null },
    },
    select: {
      id: true,
      name: true,
      fbAccountId: true,
      accessToken: true,
      lastSyncedAt: true,
    },
  });

  if (accounts.length === 0) {
    return { syncedAccounts: 0, totalCampaigns: 0, errors: [] };
  }

  // Nếu là auto-sync ngầm (skipIfSyncedWithinMs > 0), bỏ qua các TKQC vừa được đồng bộ gần đây để chống bão Meta API
  const nowMs = Date.now();
  const skipWindowMs = opts.skipIfSyncedWithinMs || 0;
  const accountsToSync =
    skipWindowMs > 0
      ? accounts.filter(
          (acc) => !acc.lastSyncedAt || nowMs - acc.lastSyncedAt.getTime() >= skipWindowMs
        )
      : accounts;

  if (accountsToSync.length === 0) {
    return { syncedAccounts: 0, totalCampaigns: 0, errors: [] };
  }

  // Nhóm các TKQC dùng chung Access Token để gom vào cùng 1 Meta Batch HTTP POST
  const tokenGroups = new Map<string, typeof accountsToSync>();
  const errors: string[] = [];

  for (const acc of accountsToSync) {
    if (!acc.accessToken || !acc.fbAccountId) continue;
    const plain = decryptToken(acc.accessToken);
    if (!plain) {
      errors.push(`${acc.name}: Không thể giải mã Access Token.`);
      continue;
    }
    const list = tokenGroups.get(plain) || [];
    list.push(acc);
    tokenGroups.set(plain, list);
  }

  const timeQuery = hasCustomRange
    ? `time_range=${encodeURIComponent(JSON.stringify({ since: opts.since, until: opts.until }))}`
    : `date_preset=${encodeURIComponent(safePreset)}`;
  const insightsFields =
    "campaign_id,campaign_name,spend,impressions,clicks,frequency,ctr,cpm,actions,action_values";
  const fallbackOrderValue = Number(process.env.DEFAULT_ORDER_VALUE_VND || 120000);

  let syncedAccounts = 0;
  let totalCampaigns = 0;

  const META_BATCH_SIZE = 20;

  for (const [plainToken, groupAccounts] of tokenGroups.entries()) {
    for (let i = 0; i < groupAccounts.length; i += META_BATCH_SIZE) {
      const chunk = groupAccounts.slice(i, i + META_BATCH_SIZE);
      const relativeUrls = chunk.map((acc) => {
        const fbId = acc.fbAccountId!.startsWith("act_")
          ? acc.fbAccountId!
          : `act_${acc.fbAccountId!}`;
        return (
          `${fbId}/insights?level=campaign&${timeQuery}` +
          `&use_unified_attribution_setting=true` +
          `&fields=${encodeURIComponent(insightsFields)}&limit=1000`
        );
      });

      const batchRes = await executeMetaBatchGet(plainToken, relativeUrls);

      if (!batchRes.ok) {
        // Fallback gọi lẻ từng TK nếu cả batch lỗi
        const fallbackResults = await Promise.all(
          chunk.map((acc) => syncFacebookCampaignsDetailed(acc.id, opts))
        );
        for (let k = 0; k < fallbackResults.length; k++) {
          const r = fallbackResults[k];
          if (r.ok) {
            syncedAccounts++;
            totalCampaigns += r.syncedCount;
          } else if (r.error) {
            errors.push(`${chunk[k].name}: ${r.error}`);
          }
        }
        continue;
      }

      // Xử lý dữ liệu trả về & ghi DB song song theo lô 5 TK để tối ưu NeonDB pool
      const dbJobs: Array<() => Promise<void>> = [];

      for (let k = 0; k < chunk.length; k++) {
        const acc = chunk[k];
        const sub = batchRes.responses[k];

        if (!sub || !sub.ok) {
          // Nếu 1 TK đơn lẻ trong batch bị rate-limit hoặc lỗi tạm thời -> thử gọi lẻ 1 lần
          if (sub?.isRateLimit || (sub && sub.code >= 500)) {
            dbJobs.push(async () => {
              const retry = await syncFacebookCampaignsDetailed(acc.id, opts);
              if (retry.ok) {
                syncedAccounts++;
                totalCampaigns += retry.syncedCount;
              } else if (retry.error) {
                errors.push(`${acc.name}: ${retry.error}`);
              }
            });
          } else {
            const errMsg = redactSecrets(
              sub?.data?.error?.message || `Meta API HTTP ${sub?.code ?? 500}`
            );
            errors.push(`${acc.name}: ${errMsg}`);
            dbJobs.push(async () => {
              await db.adAccount
                .update({
                  where: { id: acc.id },
                  data: { lastSyncError: errMsg.slice(0, 500) },
                })
                .catch(() => {});
            });
          }
          continue;
        }

        dbJobs.push(async () => {
          const allInsightRows: RawInsightRow[] = Array.isArray(sub.data?.data)
            ? [...sub.data.data]
            : [];

          let nextUrl: string | null = sub.data?.paging?.next || null;
          let guard = 0;
          while (nextUrl && guard < 10) {
            guard++;
            const pageRes = await fetchMetaJsonWithRetry(nextUrl);
            if (!pageRes.ok) break;
            if (Array.isArray(pageRes.data?.data)) {
              allInsightRows.push(...pageRes.data.data);
            }
            nextUrl = pageRes.data?.paging?.next || null;
          }

          const { items } = parseRawInsightRowsForSync(allInsightRows, fallbackOrderValue);
          await persistAccountCampaignsToDb(acc.id, items);
          syncedAccounts++;
          totalCampaigns += items.length;
        });
      }

      const DB_CONCURRENCY = 5;
      for (let j = 0; j < dbJobs.length; j += DB_CONCURRENCY) {
        await Promise.all(dbJobs.slice(j, j + DB_CONCURRENCY).map((fn) => fn()));
      }
    }
  }

  return { syncedAccounts, totalCampaigns, errors };
}

export function extractRawFbCampaignId(dbCampaignId: string): string {
  const idx = dbCampaignId.indexOf("_");
  return idx >= 0 ? dbCampaignId.slice(idx + 1) : dbCampaignId;
}

/**
 * Kiểm tra trạng thái hoạt động thực tế (effective_status === "ACTIVE") trên Facebook
 * cho tối đa 50 campaignId trong 1 lần gọi API duy nhất.
 * Trả về tập hợp các DB campaignId THỰC SỰ đang chạy.
 */
export async function getTrulyActiveFacebookCampaignIds(
  campaignIds: string[],
  encryptedAccessToken: string
): Promise<Set<string> | null> {
  if (campaignIds.length === 0) return new Set();
  const plainToken = decryptToken(encryptedAccessToken);
  if (!plainToken) return null;

  const activeSet = new Set<string>();
  const CHUNK_SIZE = 50;

  try {
    for (let i = 0; i < campaignIds.length; i += CHUNK_SIZE) {
      const chunk = campaignIds.slice(i, i + CHUNK_SIZE);
      const rawIds = chunk.map(extractRawFbCampaignId);
      const url =
        `https://graph.facebook.com/${FB_GRAPH_VERSION}/` +
        `?ids=${encodeURIComponent(Array.from(new Set(rawIds)).join(","))}` +
        `&fields=id,status,effective_status`;

      const res = await fetchMetaJsonWithRetry(url, 1, plainToken);
      if (!res.ok || !res.data || typeof res.data !== "object") {
        return null;
      }

      for (const dbId of chunk) {
        const rawId = extractRawFbCampaignId(dbId);
        const entry = res.data[rawId];
        if (entry && entry.effective_status === "ACTIVE") {
          activeSet.add(dbId);
        }
      }
    }
    return activeSet;
  } catch (error) {
    console.warn("[FB API] Không thể kiểm tra effective_status:", error);
    return null;
  }
}

// Tạm khóa toàn bộ thao tác bật/tắt chiến dịch và tăng/giảm ngân sách lên Facebook để đảm bảo an toàn 100%
export const ADS_MUTATIONS_DISABLED = process.env.ENABLE_ADS_MUTATIONS !== "true";

/**
 * Cập nhật trạng thái chiến dịch quảng cáo (ACTIVE / PAUSED) trực tiếp trên Facebook
 */
export async function updateFacebookCampaignStatus(
  campaignId: string,
  status: "ACTIVE" | "PAUSED",
  accessToken: string
): Promise<boolean> {
  if (ADS_MUTATIONS_DISABLED) {
    console.warn(`[FB API - ReadOnly] Đã chặn thao tác đổi trạng thái (${status}) cho chiến dịch ${campaignId}.`);
    return false;
  }
  try {
    const plainToken = decryptToken(accessToken);
    if (!plainToken) return false;

    const rawId = extractRawFbCampaignId(campaignId);
    const url = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${rawId}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status,
        access_token: plainToken,
      }),
    });

    const data = await res.json();
    return !!data.success;
  } catch (error) {
    console.error(`[FB API] Lỗi cập nhật trạng thái (${status}) cho chiến dịch ${campaignId}:`, error);
    return false;
  }
}

export async function pauseFacebookCampaign(campaignId: string, accessToken: string): Promise<boolean> {
  return updateFacebookCampaignStatus(campaignId, "PAUSED", accessToken);
}

export async function resumeFacebookCampaign(campaignId: string, accessToken: string): Promise<boolean> {
  return updateFacebookCampaignStatus(campaignId, "ACTIVE", accessToken);
}

/**
 * Tăng hoặc điều chỉnh ngân sách chiến dịch trực tiếp trên Facebook
 */
export async function updateFacebookCampaignBudget(
  campaignId: string,
  newBudget: number,
  accessToken: string,
  currency = "VND"
): Promise<boolean> {
  if (ADS_MUTATIONS_DISABLED) {
    console.warn(`[FB API - ReadOnly] Đã chặn thao tác đổi ngân sách cho chiến dịch ${campaignId}.`);
    return false;
  }
  try {
    const plainToken = decryptToken(accessToken);
    if (!plainToken) return false;

    const rawId = extractRawFbCampaignId(campaignId);
    const url = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${rawId}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        daily_budget: toFbBudget(newBudget, currency),
        access_token: plainToken,
      }),
    });

    const data = await res.json();
    return !!data.success;
  } catch (error) {
    console.error(`[FB API] Lỗi cập nhật ngân sách cho chiến dịch ${campaignId}:`, error);
    return false;
  }
}

export interface CampaignInsightSnapshotItem {
  campaignId: string;
  campaignName: string;
  adAccountId: string;
  fbAccountId: string;
  adAccountName: string;
  currency: string;
  spend: number;
  messagingConversations: number;
  conversions: number;
}

/**
 * Lấy trực tiếp số liệu insights theo khung ngày (since..until) từ Facebook cho 1 tài khoản quảng cáo
 * MÀ KHÔNG ghi đè số liệu hôm nay trong bảng Campaign (dùng cho đẩy báo cáo Google Sheet mốc 17h / 24h hoặc backfill ngày cũ).
 */
export async function fetchFacebookCampaignInsightsForRange(
  adAccount: {
    id: string;
    fbAccountId: string | null;
    name: string;
    currency: string;
    accessToken: string | null;
  },
  since: string,
  until: string,
  pageLimit = 200
): Promise<{ ok: boolean; items: CampaignInsightSnapshotItem[]; error?: string }> {
  if (!adAccount.fbAccountId || !adAccount.accessToken) {
    return { ok: false, items: [], error: "Thiếu fbAccountId hoặc Access Token." };
  }
  const plainToken = decryptToken(adAccount.accessToken);
  if (!plainToken) {
    return { ok: false, items: [], error: "Không giải mã được Access Token." };
  }

  const fbAccountId = adAccount.fbAccountId.startsWith("act_")
    ? adAccount.fbAccountId
    : `act_${adAccount.fbAccountId}`;
  const timeQuery = `time_range=${encodeURIComponent(JSON.stringify({ since, until }))}`;
  const fields = "campaign_id,campaign_name,spend,actions";
  const firstUrl =
    `https://graph.facebook.com/${FB_GRAPH_VERSION}/${fbAccountId}/insights` +
    `?level=campaign&${timeQuery}&use_unified_attribution_setting=true` +
    `&fields=${encodeURIComponent(fields)}&limit=${pageLimit}`;

  let firstRes = await fetchMetaJsonWithRetry(firstUrl, 2, plainToken);
  // Nếu Meta báo quá nhiều dữ liệu (HTTP 400 / code 1) khi quét khoảng ngày dài -> tự giảm limit xuống 50 và thử lại
  if (!firstRes.ok && pageLimit > 50) {
    const smallerUrl =
      `https://graph.facebook.com/${FB_GRAPH_VERSION}/${fbAccountId}/insights` +
      `?level=campaign&${timeQuery}&use_unified_attribution_setting=true` +
      `&fields=${encodeURIComponent(fields)}&limit=50`;
    firstRes = await fetchMetaJsonWithRetry(smallerUrl, 2, plainToken);
  }
  if (!firstRes.ok) {
    return {
      ok: false,
      items: [],
      error: firstRes.data?.error?.message || `Meta API HTTP ${firstRes.status}`,
    };
  }

  const rows: RawInsightRow[] = Array.isArray(firstRes.data?.data) ? [...firstRes.data.data] : [];
  let nextUrl: string | null = firstRes.data?.paging?.next || null;
  let guard = 0;
  while (nextUrl && guard < 25) {
    guard++;
    const pageRes = await fetchMetaJsonWithRetry(nextUrl);
    if (!pageRes.ok) break;
    if (Array.isArray(pageRes.data?.data)) {
      rows.push(...pageRes.data.data);
    }
    nextUrl = pageRes.data?.paging?.next || null;
  }

  const items: CampaignInsightSnapshotItem[] = [];
  for (const row of rows) {
    if (!row.campaign_id) continue;
    const spend = parseFloat(row.spend || "0") || 0;
    const actions = row.actions || [];
    const messagingAction =
      actions.find((a) => a.action_type === "onsite_conversion.messaging_conversation_started_7d") ||
      actions.find((a) => a.action_type === "messaging_conversation_started_7d");
    const messagingConversations = messagingAction
      ? parseInt(messagingAction.value || "0", 10) || 0
      : 0;

    const checkoutAction =
      actions.find((a) => a.action_type === "omni_initiated_checkout") ||
      actions.find((a) => a.action_type === "initiate_checkout") ||
      actions.find((a) => a.action_type === "offsite_conversion.fb_pixel_initiate_checkout") ||
      actions.find((a) => a.action_type === "onsite_conversion.initiate_checkout") ||
      actions.find((a) => a.action_type === "app_custom_event.fb_mobile_initiated_checkout");
    const conversions = checkoutAction ? parseInt(checkoutAction.value || "0", 10) || 0 : 0;

    if (spend > 0 || messagingConversations > 0 || conversions > 0) {
      items.push({
        campaignId: row.campaign_id,
        campaignName: row.campaign_name || `Campaign ${row.campaign_id}`,
        adAccountId: adAccount.id,
        fbAccountId,
        adAccountName: adAccount.name,
        currency: adAccount.currency || "VND",
        spend,
        messagingConversations,
        conversions,
      });
    }
  }

  return { ok: true, items };
}

/**
 * Quét nhanh insights theo khung ngày cho hàng loạt TKQC bằng Meta Graph Batch API
 * (gom tới 25 TKQC trong 1 HTTP POST duy nhất + chỉ lấy 4 trường nhẹ + lọc spend > 0 trên server Meta).
 */
export async function fetchFacebookCampaignInsightsBatch(
  adAccounts: Array<{
    id: string;
    fbAccountId: string | null;
    name: string;
    currency: string;
    accessToken: string | null;
  }>,
  since: string,
  until: string
): Promise<{
  items: CampaignInsightSnapshotItem[];
  syncedAccounts: number;
  syncErrors: number;
  firstError?: string;
}> {
  const items: CampaignInsightSnapshotItem[] = [];
  let syncedAccounts = 0;
  let syncErrors = 0;
  let firstError: string | undefined;

  if (adAccounts.length === 0) {
    return { items, syncedAccounts, syncErrors };
  }

  const tokenGroups = new Map<string, typeof adAccounts>();
  for (const acc of adAccounts) {
    if (!acc.fbAccountId || !acc.accessToken) {
      syncErrors++;
      if (!firstError) firstError = "Thiếu fbAccountId hoặc Access Token.";
      continue;
    }
    const plain = decryptToken(acc.accessToken);
    if (!plain) {
      syncErrors++;
      if (!firstError) firstError = "Không giải mã được Access Token.";
      continue;
    }
    const list = tokenGroups.get(plain) || [];
    list.push(acc);
    tokenGroups.set(plain, list);
  }

  const timeQuery = `time_range=${encodeURIComponent(JSON.stringify({ since, until }))}`;
  const fields = "campaign_id,campaign_name,spend,actions";
  // Khoảng nhiều ngày (VD 3 tháng / 1 năm) dùng lô 10 TK & limit=200 để Meta không trả lỗi "reduce the amount of data"
  const isMultiDay = since !== until;
  const META_BATCH_SIZE = isMultiDay ? 10 : 25;
  const PAGE_LIMIT = isMultiDay ? 200 : 500;

  const parseRows = (
    rows: RawInsightRow[],
    acc: (typeof adAccounts)[number],
    fbAccountId: string
  ) => {
    for (const row of rows) {
      if (!row.campaign_id) continue;
      const spend = parseFloat(row.spend || "0") || 0;
      const actions = row.actions || [];
      const messagingAction =
        actions.find((a) => a.action_type === "onsite_conversion.messaging_conversation_started_7d") ||
        actions.find((a) => a.action_type === "messaging_conversation_started_7d");
      const messagingConversations = messagingAction
        ? parseInt(messagingAction.value || "0", 10) || 0
        : 0;

      const checkoutAction =
        actions.find((a) => a.action_type === "omni_initiated_checkout") ||
        actions.find((a) => a.action_type === "initiate_checkout") ||
        actions.find((a) => a.action_type === "offsite_conversion.fb_pixel_initiate_checkout") ||
        actions.find((a) => a.action_type === "onsite_conversion.initiate_checkout") ||
        actions.find((a) => a.action_type === "app_custom_event.fb_mobile_initiated_checkout");
      const conversions = checkoutAction ? parseInt(checkoutAction.value || "0", 10) || 0 : 0;

      if (spend > 0 || messagingConversations > 0 || conversions > 0) {
        items.push({
          campaignId: row.campaign_id,
          campaignName: row.campaign_name || `Campaign ${row.campaign_id}`,
          adAccountId: acc.id,
          fbAccountId,
          adAccountName: acc.name,
          currency: acc.currency || "VND",
          spend,
          messagingConversations,
          conversions,
        });
      }
    }
  };

  for (const [plainToken, groupAccounts] of tokenGroups.entries()) {
    for (let i = 0; i < groupAccounts.length; i += META_BATCH_SIZE) {
      const chunk = groupAccounts.slice(i, i + META_BATCH_SIZE);
      const relativeUrls = chunk.map((acc) => {
        const fbId = acc.fbAccountId!.startsWith("act_")
          ? acc.fbAccountId!
          : `act_${acc.fbAccountId!}`;
        return (
          `${fbId}/insights?level=campaign&${timeQuery}` +
          `&use_unified_attribution_setting=true` +
          `&fields=${encodeURIComponent(fields)}&limit=${PAGE_LIMIT}`
        );
      });

      const batchRes = await executeMetaBatchGet(plainToken, relativeUrls);

      if (!batchRes.ok) {
        // Fallback gọi song song từng TK nếu batch lỗi
        const fallback = await Promise.all(
          chunk.map((acc) => fetchFacebookCampaignInsightsForRange(acc, since, until))
        );
        for (const r of fallback) {
          if (r.ok) {
            syncedAccounts++;
            items.push(...r.items);
          } else {
            syncErrors++;
            if (!firstError && r.error) firstError = r.error;
          }
        }
        continue;
      }

      for (let k = 0; k < chunk.length; k++) {
        const acc = chunk[k];
        const fbId = acc.fbAccountId!.startsWith("act_")
          ? acc.fbAccountId!
          : `act_${acc.fbAccountId!}`;
        const sub = batchRes.responses[k];

        if (!sub || !sub.ok) {
          // Tự động fallback gọi lẻ với limit nhỏ (100 -> 50) cho mọi lỗi tạm thời / quá tải dữ liệu (kể cả HTTP 400 reduce data)
          const retry = await fetchFacebookCampaignInsightsForRange(acc, since, until, 100);
          if (retry.ok) {
            syncedAccounts++;
            items.push(...retry.items);
          } else {
            syncErrors++;
            const msg = retry.error || sub?.data?.error?.message || `Meta API HTTP ${sub?.code ?? 500}`;
            if (!firstError) firstError = `${acc.name}: ${msg}`;
          }
          continue;
        }

        const rows: RawInsightRow[] = Array.isArray(sub.data?.data) ? [...sub.data.data] : [];
        let nextUrl: string | null = sub.data?.paging?.next || null;
        let guard = 0;
        while (nextUrl && guard < 25) {
          guard++;
          const pageRes = await fetchMetaJsonWithRetry(nextUrl);
          if (!pageRes.ok) break;
          if (Array.isArray(pageRes.data?.data)) {
            rows.push(...pageRes.data.data);
          }
          nextUrl = pageRes.data?.paging?.next || null;
        }

        parseRows(rows, acc, fbId);
        syncedAccounts++;
      }
    }
  }

  return { items, syncedAccounts, syncErrors, firstError };
}

export type FbCampaignObjective =
  | "OUTCOME_ENGAGEMENT"
  | "OUTCOME_SALES"
  | "OUTCOME_LEADS"
  | "OUTCOME_TRAFFIC";

/**
 * Nhân bản chiến dịch thắng trực tiếp trên Facebook (luôn tạo ở trạng thái PAUSED để đảm bảo an toàn 100%).
 * Hỗ trợ deep_copy=true để sao chép toàn bộ AdSet, Target, Pixel, Bài viết Creative.
 */
export async function cloneFacebookCampaignPaused(params: {
  sourceCampaignId: string;
  encryptedAccessToken: string;
  newName: string;
  deepCopy?: boolean;
  newDailyBudget?: number; // Chỉ áp dụng nếu > 0 và camp là CBO
  currency?: string;
}): Promise<{ ok: boolean; newCampaignId?: string; error?: string }> {
  try {
    const plainToken = decryptToken(params.encryptedAccessToken);
    if (!plainToken) {
      return { ok: false, error: "Không giải mã được Access Token." };
    }

    const rawSourceId = extractRawFbCampaignId(params.sourceCampaignId);
    const copyUrl = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${rawSourceId}/copies`;

    const formBody = new URLSearchParams();
    formBody.set("access_token", plainToken);
    formBody.set("status_option", "PAUSED");
    formBody.set("deep_copy", params.deepCopy !== false ? "true" : "false");

    const copyRes = await fetch(copyUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: formBody.toString(),
    });
    const copyData = await copyRes.json().catch(() => ({}));

    if (!copyRes.ok || !copyData.copied_campaign_id) {
      return {
        ok: false,
        error:
          copyData?.error?.error_user_msg ||
          copyData?.error?.message ||
          `Lỗi nhân bản chiến dịch Facebook (HTTP ${copyRes.status})`,
      };
    }

    const newCampaignId = String(copyData.copied_campaign_id);

    // Đổi tên chuẩn cú pháp công ty (và cập nhật ngân sách CBO nếu người dùng yêu cầu)
    const updateBody = new URLSearchParams();
    updateBody.set("access_token", plainToken);
    updateBody.set("name", params.newName);
    updateBody.set("status", "PAUSED");
    if (params.newDailyBudget && params.newDailyBudget > 0) {
      updateBody.set(
        "daily_budget",
        String(toFbBudget(params.newDailyBudget, params.currency || "VND"))
      );
    }

    const updateUrl = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${newCampaignId}`;
    await fetch(updateUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: updateBody.toString(),
    }).catch(() => {});

    return { ok: true, newCampaignId };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Lỗi kết nối Meta API khi nhân bản.",
    };
  }
}

/**
 * Tạo mới khung chiến dịch trên Facebook ở trạng thái PAUSED (an toàn 100%, không tự chạy tiêu tiền).
 */
export async function createFacebookDraftCampaign(params: {
  fbAccountId: string;
  encryptedAccessToken: string;
  name: string;
  objective: FbCampaignObjective;
  budgetType: "CBO" | "ABO";
  dailyBudget?: number;
  currency?: string;
}): Promise<{ ok: boolean; newCampaignId?: string; error?: string }> {
  try {
    const plainToken = decryptToken(params.encryptedAccessToken);
    if (!plainToken) {
      return { ok: false, error: "Không giải mã được Access Token." };
    }

    const actId = params.fbAccountId.startsWith("act_")
      ? params.fbAccountId
      : `act_${params.fbAccountId}`;
    const url = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${actId}/campaigns`;

    const formBody = new URLSearchParams();
    formBody.set("access_token", plainToken);
    formBody.set("name", params.name);
    formBody.set("objective", params.objective);
    formBody.set("status", "PAUSED");
    formBody.set("special_ad_categories", JSON.stringify([]));

    if (params.budgetType === "CBO" && params.dailyBudget && params.dailyBudget > 0) {
      formBody.set(
        "daily_budget",
        String(toFbBudget(params.dailyBudget, params.currency || "VND"))
      );
      formBody.set("bid_strategy", "LOWEST_COST_WITHOUT_CAP");
    }

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: formBody.toString(),
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok || !data.id) {
      return {
        ok: false,
        error:
          data?.error?.error_user_msg ||
          data?.error?.message ||
          `Lỗi tạo chiến dịch Facebook (HTTP ${res.status})`,
      };
    }

    return { ok: true, newCampaignId: String(data.id) };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Lỗi kết nối Meta API khi tạo chiến dịch.",
    };
  }
}

export function getFbAccountStatusLabel(code: number): {
  label: string;
  severity: "ok" | "warning" | "danger";
} {
  switch (code) {
    case 1:
      return { label: "Hoạt động (ACTIVE)", severity: "ok" };
    case 2:
      return { label: "Vô hiệu hóa (DISABLED)", severity: "danger" };
    case 3:
      return { label: "Nợ thẻ / Chưa thanh toán (UNSETTLED)", severity: "danger" };
    case 7:
      return { label: "Đang xét duyệt rủi ro (PENDING_RISK_REVIEW)", severity: "warning" };
    case 8:
      return { label: "Chờ quyết toán (PENDING_SETTLEMENT)", severity: "warning" };
    case 9:
      return { label: "Đang ân hạn thanh toán (IN_GRACE_PERIOD)", severity: "warning" };
    case 100:
      return { label: "Chờ đóng (PENDING_CLOSURE)", severity: "danger" };
    case 101:
      return { label: "Đã đóng (CLOSED)", severity: "danger" };
    default:
      return { label: `Trạng thái #${code}`, severity: "warning" };
  }
}

/**
 * Quét nhanh tình trạng sức khỏe (account_status, balance) cho toàn bộ TKQC theo lô 50 TK/request
 */
export async function checkAdAccountsHealthFromFacebook(ownerId?: string): Promise<{
  checked: number;
  unhealthy: Array<{
    id: string;
    fbAccountId: string;
    name: string;
    fbAccountStatus: number;
    statusLabel: string;
    severity: "ok" | "warning" | "danger";
    balance: number;
    currency: string;
  }>;
}> {
  const accounts = await db.adAccount.findMany({
    where: {
      ...(ownerId ? { ownerId } : {}),
      fbAccountId: { not: null },
      accessToken: { not: null },
    },
    select: {
      id: true,
      fbAccountId: true,
      name: true,
      currency: true,
      accessToken: true,
    },
  });

  // Gom theo token để gọi batch /?ids=act_1,act_2... (tối đa 50 TK mỗi request)
  const byToken = new Map<string, typeof accounts>();
  for (const acc of accounts) {
    const plain = decryptToken(acc.accessToken);
    if (!plain) continue;
    const list = byToken.get(plain) || [];
    list.push(acc);
    byToken.set(plain, list);
  }

  let checked = 0;
  const unhealthyMap = new Map<
    string,
    {
      id: string;
      fbAccountId: string;
      name: string;
      fbAccountStatus: number;
      statusLabel: string;
      severity: "ok" | "warning" | "danger";
      balance: number;
      currency: string;
    }
  >();

  for (const [plainToken, accList] of byToken.entries()) {
    const CHUNK = 50;
    for (let i = 0; i < accList.length; i += CHUNK) {
      const batch = accList.slice(i, i + CHUNK);
      const actIds = batch.map((a) =>
        a.fbAccountId!.startsWith("act_") ? a.fbAccountId! : `act_${a.fbAccountId}`
      );
      const url =
        `https://graph.facebook.com/${FB_GRAPH_VERSION}/` +
        `?ids=${encodeURIComponent(Array.from(new Set(actIds)).join(","))}` +
        `&fields=id,name,account_status,balance,currency`;

      const res = await fetchMetaJsonWithRetry(url, 1, plainToken);
      if (!res.ok || !res.data) continue;

      for (const acc of batch) {
        const actId = acc.fbAccountId!.startsWith("act_")
          ? acc.fbAccountId!
          : `act_${acc.fbAccountId}`;
        const info = res.data[actId];
        if (!info) continue;
        checked++;

        const statusCode = Number(info.account_status || 1);
        const currency = info.currency || acc.currency || "VND";
        const balance = fromFbBudget(info.balance, currency);

        await db.adAccount
          .update({
            where: { id: acc.id },
            data: {
              fbAccountStatus: statusCode,
              status: statusCode === 1 ? "ACTIVE" : "PAUSED",
              balance,
            },
          })
          .catch(() => {});

        if (statusCode !== 1) {
          const meta = getFbAccountStatusLabel(statusCode);
          unhealthyMap.set(actId, {
            id: acc.id,
            fbAccountId: actId,
            name: info.name || acc.name,
            fbAccountStatus: statusCode,
            statusLabel: meta.label,
            severity: meta.severity,
            balance,
            currency,
          });
        }
      }
    }
  }

  return {
    checked,
    unhealthy: Array.from(unhealthyMap.values()),
  };
}

export interface AdCreativeFatigueItem {
  id: string;
  name: string;
  effectiveStatus: string;
  thumbnailUrl: string | null;
  spend: number;
  impressions: number;
  clicks: number;
  frequency: number;
  ctr: number;
  cpm: number;
  messagingConversations: number;
  conversions: number;
  cpa: number;
  verdict: "WINNER" | "FATIGUED" | "WARNING" | "NORMAL";
  verdictLabel: string;
}

/**
 * Quét chi tiết cấp độ Bài quảng cáo (Ad-Level Creative Fatigue) trong 7 ngày gần nhất cho 1 chiến dịch:
 * trả về thumbnail, Frequency, CTR, CPM, MSG, BĐTT, CP/BĐTT và phân loại Bài thắng / Bài đang mỏi.
 */
export async function fetchCampaignAdsFatigue(params: {
  rawFbCampaignId: string;
  encryptedAccessToken: string;
  currency?: string;
  usdToVndRate?: number;
  fatigueFreqWarning?: number;
  fatigueFreqDanger?: number;
}): Promise<{ ok: boolean; ads: AdCreativeFatigueItem[]; error?: string }> {
  const plainToken = decryptToken(params.encryptedAccessToken);
  if (!plainToken) {
    return { ok: false, ads: [], error: "Không giải mã được Access Token." };
  }

  const freqWarn = params.fatigueFreqWarning || 2.2;
  const freqDanger = params.fatigueFreqDanger || 3.5;
  const isUsd = (params.currency || "VND").toUpperCase() === "USD";
  const rate = isUsd ? params.usdToVndRate || 25500 : 1;

  const fields =
    "id,name,effective_status,creative{thumbnail_url},insights.date_preset(last_7d).use_unified_attribution_setting(true){spend,impressions,clicks,frequency,ctr,cpm,actions}";
  const url =
    `https://graph.facebook.com/${FB_GRAPH_VERSION}/${encodeURIComponent(params.rawFbCampaignId)}/ads` +
    `?fields=${encodeURIComponent(fields)}&limit=50`;

  const res = await fetchMetaJsonWithRetry(url, 1, plainToken);
  if (!res.ok) {
    return {
      ok: false,
      ads: [],
      error: redactSecrets(res.data?.error?.message || `Meta API HTTP ${res.status}`),
    };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rawAds: any[] = Array.isArray(res.data?.data) ? res.data.data : [];
  const ads: AdCreativeFatigueItem[] = [];

  for (const ad of rawAds) {
    const ins = ad?.insights?.data?.[0] || {};
    const spendRaw = parseFloat(ins.spend || "0") || 0;
    const spend = Math.round(spendRaw * rate);
    const impressions = parseInt(ins.impressions || "0", 10) || 0;
    const clicks = parseInt(ins.clicks || "0", 10) || 0;
    const frequency = parseFloat(ins.frequency || "0") || 0;
    const ctr = parseFloat(ins.ctr || "0") || 0;
    const cpm = Math.round((parseFloat(ins.cpm || "0") || 0) * rate);

    const actions: Array<{ action_type?: string; value?: string }> = Array.isArray(ins.actions)
      ? ins.actions
      : [];
    const msgAct =
      actions.find((a) => a.action_type === "onsite_conversion.messaging_conversation_started_7d") ||
      actions.find((a) => a.action_type === "messaging_conversation_started_7d");
    const messagingConversations = msgAct ? parseInt(msgAct.value || "0", 10) || 0 : 0;

    const checkoutAct =
      actions.find((a) => a.action_type === "omni_initiated_checkout") ||
      actions.find((a) => a.action_type === "initiate_checkout") ||
      actions.find((a) => a.action_type === "offsite_conversion.fb_pixel_initiate_checkout") ||
      actions.find((a) => a.action_type === "onsite_conversion.initiate_checkout");
    const conversions = checkoutAct ? parseInt(checkoutAct.value || "0", 10) || 0 : 0;
    const cpa = conversions > 0 ? Math.round(spend / conversions) : 0;

    let verdict: AdCreativeFatigueItem["verdict"] = "NORMAL";
    let verdictLabel = "Bình thường";

    if (frequency >= freqDanger || (frequency >= freqWarn && ctr > 0 && ctr < 1.0 && spend >= 200000)) {
      verdict = "FATIGUED";
      verdictLabel = "Mỏi bài — nên thay creative";
    } else if (frequency >= freqWarn || (spend >= 400000 && conversions === 0)) {
      verdict = "WARNING";
      verdictLabel = frequency >= freqWarn ? "Sắp mỏi (Freq cao)" : "Tiêu cao chưa ra BĐTT";
    } else if (conversions >= 2 && (cpa === 0 || cpa <= 500000)) {
      verdict = "WINNER";
      verdictLabel = "Bài thắng — nên nhân bản";
    }

    ads.push({
      id: String(ad.id || ""),
      name: String(ad.name || `Ad ${ad.id}`),
      effectiveStatus: String(ad.effective_status || "UNKNOWN"),
      thumbnailUrl: ad?.creative?.thumbnail_url ? String(ad.creative.thumbnail_url) : null,
      spend,
      impressions,
      clicks,
      frequency,
      ctr,
      cpm,
      messagingConversations,
      conversions,
      cpa,
      verdict,
      verdictLabel,
    });
  }

  ads.sort((a, b) => b.spend - a.spend);
  return { ok: true, ads };
}

export interface ResolvedFbAdInfo {
  adId: string;
  adName: string;
  accountId: string; // dạng số không có act_
  campaignId: string;
  campaignName: string;
}

/**
 * Truy tìm thông tin nhiều ID bài quảng cáo (`ad_id`) cùng lúc qua Meta Graph API (tối đa 50 ID / 1 request)
 * để tự động xác định TKQC (`account_id`) & tên chiến dịch (`campaign.name`) phục vụ chia doanh thu thực cho nhân sự.
 */
export async function resolveFacebookAdIdsBatch(
  adIds: string[],
  encryptedAccessToken: string
): Promise<Map<string, ResolvedFbAdInfo>> {
  const result = new Map<string, ResolvedFbAdInfo>();
  const uniqueIds = Array.from(new Set(adIds.map((x) => x.trim()).filter((x) => /^\d{6,}$/.test(x))));
  if (uniqueIds.length === 0) return result;

  const plainToken = decryptToken(encryptedAccessToken);
  if (!plainToken) return result;

  const CHUNK_SIZE = 50;
  for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
    const url =
      `https://graph.facebook.com/${FB_GRAPH_VERSION}/` +
      `?ids=${encodeURIComponent(chunk.join(","))}` +
      `&fields=${encodeURIComponent("id,name,account_id,campaign{id,name}")}`;

    const res = await fetchMetaJsonWithRetry(url, 1, plainToken);
    if (!res.ok || !res.data || typeof res.data !== "object") continue;

    for (const id of chunk) {
      const entry = res.data[id];
      if (!entry || entry.error) continue;
      const accountId = String(entry.account_id || "").replace(/^act_/i, "");
      result.set(id, {
        adId: id,
        adName: String(entry.name || ""),
        accountId,
        campaignId: String(entry.campaign?.id || ""),
        campaignName: String(entry.campaign?.name || ""),
      });
    }
  }

  return result;
}

/**
 * Quét nhanh các TKQC qua Meta Graph Batch API (25 TK/POST) để truy tìm bài quảng cáo (`ad_id`)
 * khớp với danh sách 4–5 số cuối ID bài quảng cáo (VD: "0397", "0501", "30581").
 * Trả về Map<suffix, ResolvedFbAdInfo[]> gồm đầy đủ adId, adName, accountId, campaignName.
 */
export async function findFacebookAdsBySuffixesBatch(
  suffixes: string[],
  adAccounts: Array<{
    fbAccountId: string | null;
    accessToken: string | null;
  }>
): Promise<Map<string, ResolvedFbAdInfo[]>> {
  const result = new Map<string, ResolvedFbAdInfo[]>();
  const cleanSuffixes = Array.from(
    new Set(suffixes.map((s) => s.trim().replace(/^act_/i, "")).filter((s) => /^\d{4,}$/.test(s)))
  );
  if (cleanSuffixes.length === 0 || adAccounts.length === 0) return result;

  // Nhóm các TKQC theo Access Token để đóng gói vào Meta Batch API (25 TK/POST)
  const tokenGroups = new Map<string, string[]>();
  const seenAcc = new Set<string>();
  for (const acc of adAccounts) {
    if (!acc.fbAccountId || !acc.accessToken) continue;
    const fbId = acc.fbAccountId.startsWith("act_") ? acc.fbAccountId : `act_${acc.fbAccountId}`;
    if (seenAcc.has(fbId)) continue;
    seenAcc.add(fbId);
    const plain = decryptToken(acc.accessToken);
    if (!plain) continue;
    const list = tokenGroups.get(plain) || [];
    list.push(fbId);
    tokenGroups.set(plain, list);
  }

  const fields = encodeURIComponent("id,name,account_id,campaign{id,name}");
  const BATCH_SIZE = 25;

  for (const [plainToken, fbIds] of tokenGroups.entries()) {
    for (let i = 0; i < fbIds.length; i += BATCH_SIZE) {
      const chunk = fbIds.slice(i, i + BATCH_SIZE);
      const relativeUrls = chunk.map((fbId) => `${fbId}/ads?fields=${fields}&limit=500`);
      const batchRes = await executeMetaBatchGet(plainToken, relativeUrls, 1);
      if (!batchRes.ok) continue;

      for (let k = 0; k < chunk.length; k++) {
        const sub = batchRes.responses[k];
        if (!sub?.ok || !Array.isArray(sub.data?.data)) continue;
        const fallbackAccId = chunk[k].replace(/^act_/i, "");

        for (const ad of sub.data.data) {
          const adId = String(ad?.id || "");
          if (!adId) continue;

          for (const suf of cleanSuffixes) {
            if (adId === suf || adId.endsWith(suf)) {
              const list = result.get(suf) || [];
              if (!list.some((x) => x.adId === adId)) {
                list.push({
                  adId,
                  adName: String(ad?.name || ""),
                  accountId: String(ad?.account_id || fallbackAccId).replace(/^act_/i, ""),
                  campaignId: String(ad?.campaign?.id || ""),
                  campaignName: String(ad?.campaign?.name || ""),
                });
                result.set(suf, list);
              }
            }
          }
        }
      }
    }
  }

  return result;
}
