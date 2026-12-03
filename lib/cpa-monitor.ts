import { db } from "@/lib/db";
import { syncFacebookCampaignsDetailed } from "@/lib/facebook-api";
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

  // 2. Lấy toàn bộ chiến dịch có phát sinh chi tiêu hôm nay
  const campaigns = await db.campaign.findMany({
    where: {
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

  const violations: CpaViolationItem[] = [];
  const alertsToCreate: Array<{
    ownerId: string | null;
    type: "DANGER" | "WARNING";
    title: string;
    message: string;
    campaignId: string;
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
        violations.push({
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
        });

        alertsToCreate.push({
          ownerId: camp.adAccount.ownerId,
          type: "DANGER",
          title: alertTitle,
          message: `Chiến dịch "${camp.name}" (${camp.adAccount.name}) đã tiêu ${Math.round(
            camp.spend
          ).toLocaleString("vi-VN")}${unit} hôm nay nhưng chưa có lượt mua nào (Tin nhắn: ${
            camp.messagingConversations || 0
          }).`,
          campaignId: camp.id,
        });
      }
      continue;
    }

    // Điều kiện 2: CPA quá cao (> 700,000 đ / lượt mua)
    if (camp.conversions > 0 && cpaInVnd > highCpaVnd) {
      const alertTitle = "CPA quá cao";
      const key = `${camp.id}:${alertTitle}`;
      if (!alertedKeys.has(key)) {
        violations.push({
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
        });

        alertsToCreate.push({
          ownerId: camp.adAccount.ownerId,
          type: "DANGER",
          title: alertTitle,
          message: `Chiến dịch "${camp.name}" (${camp.adAccount.name}) có CPA ${Math.round(
            camp.cpa
          ).toLocaleString("vi-VN")}${unit}/lượt mua (Chi tiêu: ${Math.round(
            camp.spend
          ).toLocaleString("vi-VN")}${unit}, Lượt mua: ${camp.conversions}).`,
          campaignId: camp.id,
        });
      }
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
