import { db } from "@/lib/db";
import {
  syncFacebookCampaignsDetailed,
  getTrulyActiveFacebookCampaignIds,
} from "@/lib/facebook-api";
import { sendCpaMonitorEmail, type CpaViolationItem } from "@/lib/notifications";

export const DEFAULT_HIGH_CPA_VND = Number(process.env.ALERT_HIGH_CPA_VND || 700000);
export const DEFAULT_NO_PURCHASE_SPEND_VND = Number(
  process.env.ALERT_NO_PURCHASE_SPEND_VND || 800000
);
const DEFAULT_USD_TO_VND = Number(process.env.USD_TO_VND_RATE || 25500);
const COOLDOWN_HOURS = Number(process.env.ALERT_COOLDOWN_HOURS || 2);

export interface CpaMonitorOptions {
  syncFromFacebook?: boolean;
  forceNotify?: boolean; // Bỏ qua cooldown 2 giờ khi bấm test thủ công
  ownerId?: string; // Nếu nhân sự bấm test tay thì chỉ quét tài khoản của nhân sự đó
  highCpaVnd?: number;
  noPurchaseSpendVnd?: number;
}

export async function runCpaAndSpendMonitor(options: CpaMonitorOptions = {}) {
  const highCpaVnd = options.highCpaVnd || DEFAULT_HIGH_CPA_VND;
  const noPurchaseSpendVnd = options.noPurchaseSpendVnd || DEFAULT_NO_PURCHASE_SPEND_VND;
  const syncFromFacebook = options.syncFromFacebook !== false;
  const forceNotify = Boolean(options.forceNotify);

  let syncedAccounts = 0;
  let syncErrors = 0;

  // 1. Đồng bộ số liệu hôm nay mới nhất từ Facebook (chia lô 3 TK/lượt để không dính rate-limit)
  if (syncFromFacebook) {
    const accounts = await db.adAccount.findMany({
      where: {
        fbAccountId: { not: null },
        accessToken: { not: null },
        ...(options.ownerId ? { ownerId: options.ownerId } : {}),
      },
      select: { id: true },
    });

    const BATCH_SIZE = 3;
    for (let i = 0; i < accounts.length; i += BATCH_SIZE) {
      const batch = accounts.slice(i, i + BATCH_SIZE);
      const results = await Promise.all(
        batch.map((acc) => syncFacebookCampaignsDetailed(acc.id, { datePreset: "today" }))
      );
      for (const r of results) {
        if (r.ok) syncedAccounts++;
        else syncErrors++;
      }
    }
  }

  // 2. Chỉ lấy các chiến dịch ĐANG HOẠT ĐỘNG (status: ACTIVE) và có phát sinh chi tiêu hôm nay
  const campaigns = await db.campaign.findMany({
    where: {
      status: "ACTIVE",
      spend: { gt: 0 },
      ...(options.ownerId ? { adAccount: { ownerId: options.ownerId } } : {}),
    },
    include: {
      adAccount: {
        select: {
          id: true,
          name: true,
          currency: true,
          ownerId: true,
          accessToken: true,
        },
      },
    },
    orderBy: { spend: "desc" },
  });

  // 3. Kiểm tra cooldown 2 giờ để không spam trùng 1 chiến dịch liên tục mỗi 30 phút
  const cooldownSince = new Date(Date.now() - COOLDOWN_HOURS * 60 * 60 * 1000);
  const recentAlerts = forceNotify
    ? []
    : await db.systemAlert.findMany({
        where: {
          createdAt: { gte: cooldownSince },
          campaignId: { not: null },
          title: {
            in: ["CPA quá cao", "Chi tiêu cao chưa có lượt mua"],
          },
        },
        select: { campaignId: true, title: true },
      });

  const alertedKeys = new Set(recentAlerts.map((a) => `${a.campaignId}:${a.title}`));

  const candidateViolations: Array<{
    violation: CpaViolationItem;
    alert: {
      ownerId: string | null;
      type: "DANGER" | "WARNING";
      title: string;
      message: string;
      campaignId: string;
    };
    adAccountId: string;
    accessToken: string | null;
  }> = [];

  for (const camp of campaigns) {
    const currency = (camp.adAccount.currency || "VND").toUpperCase();
    const isUsd = currency === "USD";
    const spendInVnd = isUsd ? camp.spend * DEFAULT_USD_TO_VND : camp.spend;
    const cpaInVnd = isUsd ? camp.cpa * DEFAULT_USD_TO_VND : camp.cpa;
    const unit = isUsd ? " USD" : " đ";

    // Điều kiện 1: Tiêu quá nhiều (> 800,000 đ) mà KHÔNG có lượt mua (conversions === 0)
    if (camp.conversions === 0 && spendInVnd > noPurchaseSpendVnd) {
      const alertTitle = "Chi tiêu cao chưa có lượt mua";
      const key = `${camp.id}:${alertTitle}`;
      if (!alertedKeys.has(key)) {
        candidateViolations.push({
          adAccountId: camp.adAccount.id,
          accessToken: camp.adAccount.accessToken,
          violation: {
            campaignId: camp.id,
            campaignName: camp.name,
            adAccountName: camp.adAccount.name,
            currency,
            spend: camp.spend,
            conversions: camp.conversions,
            messagingConversations: camp.messagingConversations || 0,
            cpa: 0,
            reason: "NO_PURCHASE_HIGH_SPEND",
            reasonLabel: `Tiêu > ${Math.round(noPurchaseSpendVnd / 1000)}k · 0 đơn`,
          },
          alert: {
            ownerId: camp.adAccount.ownerId,
            type: "DANGER",
            title: alertTitle,
            message: `Chiến dịch "${camp.name}" (${camp.adAccount.name}) đã tiêu ${Math.round(
              camp.spend
            ).toLocaleString("vi-VN")}${unit} hôm nay nhưng chưa có lượt mua nào (Tin nhắn: ${
              camp.messagingConversations || 0
            }).`,
            campaignId: camp.id,
          },
        });
      }
      continue;
    }

    // Điều kiện 2: CPA quá cao (> 700,000 đ / lượt mua)
    if (camp.conversions > 0 && cpaInVnd > highCpaVnd) {
      const alertTitle = "CPA quá cao";
      const key = `${camp.id}:${alertTitle}`;
      if (!alertedKeys.has(key)) {
        candidateViolations.push({
          adAccountId: camp.adAccount.id,
          accessToken: camp.adAccount.accessToken,
          violation: {
            campaignId: camp.id,
            campaignName: camp.name,
            adAccountName: camp.adAccount.name,
            currency,
            spend: camp.spend,
            conversions: camp.conversions,
            messagingConversations: camp.messagingConversations || 0,
            cpa: camp.cpa,
            reason: "HIGH_CPA",
            reasonLabel: `CPA > ${Math.round(highCpaVnd / 1000)}k/đơn`,
          },
          alert: {
            ownerId: camp.adAccount.ownerId,
            type: "DANGER",
            title: alertTitle,
            message: `Chiến dịch "${camp.name}" (${camp.adAccount.name}) có CPA ${Math.round(
              camp.cpa
            ).toLocaleString("vi-VN")}${unit}/lượt mua (Chi tiêu: ${Math.round(
              camp.spend
            ).toLocaleString("vi-VN")}${unit}, Lượt mua: ${camp.conversions}).`,
            campaignId: camp.id,
          },
        });
      }
    }
  }

  // 3.5. Xác minh trực tiếp effective_status === "ACTIVE" trên Facebook cho các chiến dịch sắp cảnh báo
  // (Loại bỏ 100% chiến dịch đã tắt trên Ads Manager dù trước đó hôm nay đã tiêu tiền)
  const byAccount = new Map<string, { token: string; ids: string[] }>();
  for (const item of candidateViolations) {
    if (!item.accessToken) continue;
    const entry = byAccount.get(item.adAccountId) || { token: item.accessToken, ids: [] };
    entry.ids.push(item.violation.campaignId);
    byAccount.set(item.adAccountId, entry);
  }

  const confirmedActiveIds = new Set<string>();
  const confirmedPausedIds: string[] = [];

  await Promise.all(
    Array.from(byAccount.values()).map(async ({ token, ids }) => {
      const activeSet = await getTrulyActiveFacebookCampaignIds(ids, token);
      if (activeSet === null) {
        // Nếu tạm không gọi được API kiểm tra trạng thái, giữ lại theo trạng thái DB hiện tại
        for (const id of ids) confirmedActiveIds.add(id);
      } else {
        for (const id of ids) {
          if (activeSet.has(id)) confirmedActiveIds.add(id);
          else confirmedPausedIds.push(id);
        }
      }
    })
  );

  // Đồng bộ lại trạng thái PAUSED trong DB cho các chiến dịch đã tắt trên Facebook
  if (confirmedPausedIds.length > 0) {
    await db.campaign.updateMany({
      where: { id: { in: confirmedPausedIds } },
      data: { status: "PAUSED" },
    });
  }

  const violations: CpaViolationItem[] = [];
  const alertsToCreate: Array<{
    ownerId: string | null;
    type: "DANGER" | "WARNING";
    title: string;
    message: string;
    campaignId: string;
  }> = [];

  for (const item of candidateViolations) {
    // Chỉ thông báo nếu không có token (local) hoặc đã xác nhận effective_status === "ACTIVE" trên Facebook
    if (!item.accessToken || confirmedActiveIds.has(item.violation.campaignId)) {
      violations.push(item.violation);
      alertsToCreate.push(item.alert);
    }
  }

  // 4. Lưu cảnh báo + Nhật ký + Gửi Email về Gmail
  let emailResult: { sent: boolean; to?: string; reason?: string } = {
    sent: false,
    reason: "no_violations",
  };

  if (alertsToCreate.length > 0) {
    await db.systemAlert.createMany({ data: alertsToCreate });
    emailResult = await sendCpaMonitorEmail(violations, {
      highCpaVnd,
      noPurchaseSpendVnd,
    });
  }

  await db.systemLog.create({
    data: {
      ownerId: options.ownerId || null,
      action: "Quét cảnh báo CPA (30p)",
      target: `${campaigns.length} chiến dịch có chi tiêu`,
      status: "SUCCESS",
      message:
        violations.length > 0
          ? `Phát hiện ${violations.length} chiến dịch vượt ngưỡng (CPA > ${highCpaVnd.toLocaleString()}đ hoặc tiêu > ${noPurchaseSpendVnd.toLocaleString()}đ chưa có đơn). Email: ${
              emailResult.sent ? `đã gửi tới ${emailResult.to}` : emailResult.reason
            }.`
          : `Đã quét ${campaigns.length} chiến dịch có chi tiêu hôm nay — chưa phát hiện chiến dịch vượt ngưỡng.`,
    },
  });

  return {
    success: true,
    checkedCampaigns: campaigns.length,
    syncedAccounts,
    syncErrors,
    violationsCount: violations.length,
    violations,
    thresholds: { highCpaVnd, noPurchaseSpendVnd },
    email: emailResult,
  };
}
