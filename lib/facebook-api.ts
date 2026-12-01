import { db } from "./db";
import { decryptToken } from "./crypto";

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
 * Xác thực Access Token và tự động quét toàn bộ tài khoản quảng cáo Facebook (act_xxx)
 * mà tài khoản / System User này có quyền truy cập.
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

    const meRes = await fetch(
      `https://graph.facebook.com/${FB_GRAPH_VERSION}/me?fields=id,name&access_token=${encodeURIComponent(token)}`
    );
    const meData = await meRes.json();
    if (!meRes.ok || meData.error) {
      return {
        ok: false,
        accounts: [],
        error: meData?.error?.message || "Access Token không hợp lệ hoặc đã hết hạn.",
      };
    }

    const accRes = await fetch(
      `https://graph.facebook.com/${FB_GRAPH_VERSION}/me/adaccounts?fields=id,account_id,name,account_status,currency,balance,amount_spent&limit=50&access_token=${encodeURIComponent(
        token
      )}`
    );
    const accData = await accRes.json();
    if (!accRes.ok || accData.error) {
      return {
        ok: false,
        user: { id: meData.id, name: meData.name },
        accounts: [],
        error:
          accData?.error?.message ||
          "Token thiếu quyền ads_read / ads_management để đọc danh sách tài khoản quảng cáo.",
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
    }> = Array.isArray(accData.data) ? accData.data : [];

    const accounts: DiscoveredFbAdAccount[] = rawAccounts.map((acc) => {
      const currency = (acc.currency || "VND").toUpperCase();
      const statusCode = Number(acc.account_status ?? 1);
      return {
        fbAccountId: acc.id.startsWith("act_") ? acc.id : `act_${acc.account_id || acc.id}`,
        name: acc.name || `Ad Account ${acc.account_id || acc.id}`,
        status: statusCode === 1 ? "ACTIVE" : "PAUSED",
        accountStatusCode: statusCode,
        currency,
        balance: fromFbBudget(acc.balance, currency),
        amountSpent: fromFbBudget(acc.amount_spent, currency),
      };
    });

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

/**
 * Đồng bộ toàn bộ chiến dịch quảng cáo của một AdAccount từ Facebook Marketing API (trả về chi tiết lỗi)
 */
export async function syncFacebookCampaignsDetailed(
  adAccountId: string,
  datePreset: FbDatePreset = "today"
): Promise<{
  ok: boolean;
  syncedCount: number;
  error?: string;
}> {
  try {
    const safePreset: FbDatePreset = ALLOWED_DATE_PRESETS.has(datePreset) ? datePreset : "today";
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
        error: "Không thể giải mã Access Token. Hãy nhập lại Token mới.",
      };
    }

    const fbAccountId = account.fbAccountId.startsWith("act_")
      ? account.fbAccountId
      : `act_${account.fbAccountId}`;
    const currency = account.currency || "VND";

    const fields = `name,status,daily_budget,insights.date_preset(${safePreset}){spend,clicks,impressions,actions,action_values}`;
    const url = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${fbAccountId}/campaigns?fields=${encodeURIComponent(
      fields
    )}&limit=100&access_token=${encodeURIComponent(accessToken)}`;

    const res = await fetch(url);
    const data = await res.json();
    if (!res.ok || data.error) {
      return {
        ok: false,
        syncedCount: 0,
        error: data?.error?.message || `Lỗi Facebook API (HTTP ${res.status})`,
      };
    }

    if (!data.data || !Array.isArray(data.data)) {
      return { ok: true, syncedCount: 0 };
    }

    const fallbackOrderValue = Number(process.env.DEFAULT_ORDER_VALUE_VND || 120000);
    let syncedCount = 0;

    for (const fbCamp of data.data) {
      const insights = fbCamp.insights?.data?.[0] || {};
      const spend = parseFloat(insights.spend || "0");
      const clicks = parseInt(insights.clicks || "0", 10);
      const impressions = parseInt(insights.impressions || "0", 10);

      const actions: Array<{ action_type?: string; value?: string }> = insights.actions || [];

      // Lượt bắt đầu trò chuyện qua tin nhắn (Messaging Conversations Started)
      const messagingAction =
        actions.find((a) => a.action_type === "onsite_conversion.messaging_conversation_started_7d") ||
        actions.find((a) => a.action_type === "messaging_conversation_started_7d");
      const messagingConversations = messagingAction
        ? parseInt(messagingAction.value || "0", 10)
        : 0;

      // Lượt mua (Purchases) theo thứ tự ưu tiên chuẩn Trình quản lý quảng cáo Facebook
      const purchaseAction =
        actions.find((a) => a.action_type === "omni_purchase") ||
        actions.find((a) => a.action_type === "purchase") ||
        actions.find((a) => a.action_type === "offsite_conversion.fb_pixel_purchase") ||
        actions.find((a) => a.action_type === "onsite_conversion.purchase");
      const conversions = purchaseAction ? parseInt(purchaseAction.value || "0", 10) : 0;

      const actionValues: Array<{ action_type?: string; value?: string }> =
        insights.action_values || [];
      const purchaseValueEntry =
        actionValues.find((a) => a.action_type === "omni_purchase") ||
        actionValues.find((a) => a.action_type === "purchase") ||
        actionValues.find((a) => a.action_type === "offsite_conversion.fb_pixel_purchase") ||
        actionValues.find((a) => a.action_type === "onsite_conversion.purchase");
      const revenue = purchaseValueEntry?.value
        ? parseFloat(purchaseValueEntry.value)
        : conversions * fallbackOrderValue;

      const cpa = conversions > 0 ? Math.round(spend / conversions) : 0;
      const roas = spend > 0 ? parseFloat((revenue / spend).toFixed(2)) : 0;

      const fbStatus = fbCamp.status === "ACTIVE" ? "ACTIVE" : "PAUSED";
      const fbBudget = fromFbBudget(fbCamp.daily_budget, currency);

      await db.campaign.upsert({
        where: { id: fbCamp.id },
        update: {
          name: fbCamp.name,
          status: fbStatus,
          budget: fbBudget > 0 ? fbBudget : undefined,
          spend,
          impressions,
          clicks,
          messagingConversations,
          conversions,
          revenue,
          cpa,
          roas,
        },
        create: {
          id: fbCamp.id,
          adAccountId: account.id,
          name: fbCamp.name,
          status: fbStatus,
          budgetType: "CBO",
          budget: fbBudget,
          spend,
          impressions,
          clicks,
          messagingConversations,
          conversions,
          revenue,
          cpa,
          roas,
        },
      });
      syncedCount++;
    }

    return { ok: true, syncedCount };
  } catch (error) {
    console.error("[FB Sync] Lỗi đồng bộ chiến dịch Facebook:", error);
    return {
      ok: false,
      syncedCount: 0,
      error: error instanceof Error ? error.message : "Lỗi đồng bộ chiến dịch Facebook.",
    };
  }
}

export async function syncFacebookCampaigns(adAccountId: string): Promise<boolean> {
  const result = await syncFacebookCampaignsDetailed(adAccountId);
  return result.ok;
}

/**
 * Cập nhật trạng thái chiến dịch quảng cáo (ACTIVE / PAUSED) trực tiếp trên Facebook
 */
export async function updateFacebookCampaignStatus(
  campaignId: string,
  status: "ACTIVE" | "PAUSED",
  accessToken: string
): Promise<boolean> {
  try {
    const plainToken = decryptToken(accessToken);
    if (!plainToken) return false;

    const url = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${campaignId}`;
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
  try {
    const plainToken = decryptToken(accessToken);
    if (!plainToken) return false;

    const url = `https://graph.facebook.com/${FB_GRAPH_VERSION}/${campaignId}`;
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
