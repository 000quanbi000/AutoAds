import { db } from "@/lib/db";
import {
  syncFacebookCampaignsBatch,
  getTrulyActiveFacebookCampaignIds,
  extractRawFbCampaignId,
} from "@/lib/facebook-api";
import {
  EMAIL_ALERTS_DISABLED,
  sendCpaMonitorEmail,
  type CpaViolationItem,
} from "@/lib/notifications";
import { sendCpaAlertToTelegram } from "@/lib/telegram";
import { getAppSettings } from "@/lib/app-settings";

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
  const appSettings = await getAppSettings();
  const highCpaVnd = options.highCpaVnd || appSettings.highCpaVnd || DEFAULT_HIGH_CPA_VND;
  const noPurchaseSpendVnd =
    options.noPurchaseSpendVnd || appSettings.noPurchaseSpendVnd || DEFAULT_NO_PURCHASE_SPEND_VND;
  const usdToVndRate = appSettings.usdToVndRate || DEFAULT_USD_TO_VND;
  const syncFromFacebook = options.syncFromFacebook !== false;
  const forceNotify = Boolean(options.forceNotify);

  let syncedAccounts = 0;
  let syncErrors = 0;

  // 1. Đồng bộ số liệu hôm nay mới nhất từ Facebook bằng Meta Graph Batch API (20 TK/HTTP POST)
  if (syncFromFacebook) {
    const accounts = await db.adAccount.findMany({
      where: {
        fbAccountId: { not: null },
        accessToken: { not: null },
        ...(options.ownerId ? { ownerId: options.ownerId } : {}),
      },
      select: { id: true },
    });

    const batchRes = await syncFacebookCampaignsBatch(
      accounts.map((a) => a.id),
      { datePreset: "today" }
    );
    syncedAccounts = batchRes.syncedAccounts;
    syncErrors = batchRes.errors.length;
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
            in: [
              "CPA quá cao",
              "Chi tiêu cao chưa có lượt mua",
              "Chi tiêu cao chưa có BĐTT",
            ],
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
    const spendInVnd = isUsd ? camp.spend * usdToVndRate : camp.spend;
    const cpaInVnd = isUsd ? camp.cpa * usdToVndRate : camp.cpa;
    const unit = isUsd ? " USD" : " đ";

    // Điều kiện 1: Tiêu quá nhiều (> 800,000 đ) mà KHÔNG có lượt bắt đầu thanh toán (conversions === 0)
    if (camp.conversions === 0 && spendInVnd > noPurchaseSpendVnd) {
      const alertTitle = "Chi tiêu cao chưa có BĐTT";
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
            reasonLabel: `Tiêu > ${Math.round(noPurchaseSpendVnd / 1000)}k · 0 BĐTT`,
          },
          alert: {
            ownerId: camp.adAccount.ownerId,
            type: "DANGER",
            title: alertTitle,
            message: `Chiến dịch "${camp.name}" (${camp.adAccount.name}) đã tiêu ${Math.round(
              camp.spend
            ).toLocaleString("vi-VN")}${unit} hôm nay nhưng chưa có lượt bắt đầu thanh toán nào (Tin nhắn: ${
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
            reasonLabel: `CPA > ${Math.round(highCpaVnd / 1000)}k/BĐTT`,
          },
          alert: {
            ownerId: camp.adAccount.ownerId,
            type: "DANGER",
            title: alertTitle,
            message: `Chiến dịch "${camp.name}" (${camp.adAccount.name}) có CPA ${Math.round(
              camp.cpa
            ).toLocaleString("vi-VN")}${unit}/lượt BĐTT (Chi tiêu: ${Math.round(
              camp.spend
            ).toLocaleString("vi-VN")}${unit}, Bắt đầu thanh toán: ${camp.conversions}).`,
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
  const violationsByOwner = new Map<string, CpaViolationItem[]>();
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

      if (item.alert.ownerId) {
        const list = violationsByOwner.get(item.alert.ownerId) || [];
        list.push(item.violation);
        violationsByOwner.set(item.alert.ownerId, list);
      }
    }
  }

  // 4. Lưu cảnh báo + Gửi Email TÁCH RIÊNG theo từng nhân sự phụ trách + bản tổng hợp cho Admin
  let emailResult: { sent: boolean; to?: string; reason?: string } = {
    sent: false,
    reason: "no_violations",
  };

  let telegramResult: { sent: boolean; reason?: string } = {
    sent: false,
    reason: "no_violations",
  };

  if (alertsToCreate.length > 0) {
    await db.systemAlert.createMany({ data: alertsToCreate });

    // Chỉ gửi Gmail nếu ENABLE_EMAIL_ALERTS="true"; mặc định đã tắt Gmail để gửi toàn bộ sang Telegram
    if (!EMAIL_ALERTS_DISABLED) {
      const allDbRecipients = await db.alertRecipient.findMany({
        where: { enabled: true },
        include: {
          owner: { select: { id: true, role: true } },
        },
      });

      const sentToList: string[] = [];
      const errorReasons: string[] = [];

      if (options.ownerId) {
        const staffEmails = allDbRecipients
          .filter((r) => r.ownerId === options.ownerId)
          .map((r) => r.email.trim().toLowerCase());

        if (staffEmails.length > 0) {
          const res = await sendCpaMonitorEmail(
            violations,
            { highCpaVnd, noPurchaseSpendVnd },
            staffEmails
          );
          if (res.sent && res.to) sentToList.push(res.to);
          else if (res.reason) errorReasons.push(res.reason);
        } else {
          errorReasons.push("Nhân sự chưa thêm email nhận thông báo trong trang Cài đặt.");
        }
      } else {
        const adminEmails = new Set<string>();
        const envEmails =
          process.env.ALERT_EMAIL_TO ||
          process.env.ALLOWED_ADMIN_EMAIL ||
          "kyquan1506@gmail.com";
        for (const raw of envEmails.split(",")) {
          const clean = raw.trim().toLowerCase();
          if (clean) adminEmails.add(clean);
        }
        for (const r of allDbRecipients) {
          if (!r.ownerId || r.owner?.role === "ADMIN") {
            adminEmails.add(r.email.trim().toLowerCase());
          }
        }

        if (adminEmails.size > 0) {
          const dedupedAdminViolations: CpaViolationItem[] = [];
          const seenRawIds = new Set<string>();
          for (const v of violations) {
            const key = extractRawFbCampaignId(v.campaignId);
            if (seenRawIds.has(key)) continue;
            seenRawIds.add(key);
            dedupedAdminViolations.push(v);
          }

          const adminRes = await sendCpaMonitorEmail(
            dedupedAdminViolations,
            { highCpaVnd, noPurchaseSpendVnd },
            Array.from(adminEmails)
          );
          if (adminRes.sent && adminRes.to) sentToList.push(adminRes.to);
          else if (adminRes.reason) errorReasons.push(adminRes.reason);
        }

        for (const [staffOwnerId, staffViolations] of violationsByOwner.entries()) {
          const staffEmails = allDbRecipients
            .filter((r) => r.ownerId === staffOwnerId && r.owner?.role !== "ADMIN")
            .map((r) => r.email.trim().toLowerCase())
            .filter((e) => !adminEmails.has(e));

          if (staffEmails.length > 0 && staffViolations.length > 0) {
            const staffRes = await sendCpaMonitorEmail(
              staffViolations,
              { highCpaVnd, noPurchaseSpendVnd },
              staffEmails
            );
            if (staffRes.sent && staffRes.to) sentToList.push(staffRes.to);
            else if (staffRes.reason) errorReasons.push(staffRes.reason);
          }
        }
      }

      emailResult =
        sentToList.length > 0
          ? { sent: true, to: Array.from(new Set(sentToList)).join(", ") }
          : { sent: false, reason: errorReasons[0] || "Không có người nhận phù hợp." };
    } else {
      emailResult = { sent: false, reason: "Đã tắt gửi Gmail (chỉ gửi Telegram)." };
    }

    // Khử trùng lặp theo ID chiến dịch gốc trước khi bắn sang Telegram Bot
    const dedupedTelegramViolations: CpaViolationItem[] = [];
    const seenTgIds = new Set<string>();
    for (const v of violations) {
      const key = extractRawFbCampaignId(v.campaignId);
      if (seenTgIds.has(key)) continue;
      seenTgIds.add(key);
      dedupedTelegramViolations.push(v);
    }

    try {
      const tgRes = await sendCpaAlertToTelegram(
        dedupedTelegramViolations,
        { highCpaVnd, noPurchaseSpendVnd },
        options.ownerId
      );
      telegramResult = {
        sent: tgRes.sent > 0,
        reason:
          tgRes.sent > 0
            ? undefined
            : tgRes.failed > 0
            ? "Gửi Telegram thất bại (kiểm tra lại Bot Token / Chat ID)"
            : "Chưa bật hoặc chưa cấu hình Telegram Bot",
      };
    } catch (err) {
      telegramResult = {
        sent: false,
        reason: err instanceof Error ? err.message : "Lỗi gửi Telegram",
      };
    }
  }

  await db.systemLog.create({
    data: {
      ownerId: options.ownerId || null,
      action: "Quét cảnh báo CPA (30p)",
      target: `${campaigns.length} chiến dịch có chi tiêu`,
      status: "SUCCESS",
      message:
        violations.length > 0
          ? `Phát hiện ${violations.length} chiến dịch vượt ngưỡng (CPA > ${highCpaVnd.toLocaleString()}đ hoặc tiêu > ${noPurchaseSpendVnd.toLocaleString()}đ chưa có đơn). Telegram: ${
              telegramResult.sent ? "đã gửi thành công" : telegramResult.reason || "chưa cấu hình"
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
    telegram: telegramResult,
  };
}
