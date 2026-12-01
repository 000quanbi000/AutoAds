import { db } from "@/lib/db";
import { type AlertType, type LogStatus } from "@prisma/client";
import {
  ADS_MUTATIONS_DISABLED,
  pauseFacebookCampaign,
  resumeFacebookCampaign,
  updateFacebookCampaignBudget,
} from "@/lib/facebook-api";

export async function executeScheduleAction(schedule: {
  id: string;
  name: string;
  time: string;
  action: string;
}) {
  if (ADS_MUTATIONS_DISABLED) {
    return { affectedCount: 0, disabled: true };
  }
  const isLive = process.env.FACEBOOK_MODE === "live";
  const campaigns = await db.campaign.findMany({
    where: {
      status: { in: ["ACTIVE", "PAUSED"] },
      adAccount: { status: "ACTIVE" },
    },
    include: { adAccount: true },
  });

  let affectedCount = 0;
  const logsToCreate: Array<{
    action: string;
    target: string;
    status: LogStatus;
    message: string;
  }> = [];
  const alertsToCreate: Array<{
    type: AlertType;
    title: string;
    message: string;
    campaignId?: string;
  }> = [];

  for (const camp of campaigns) {
    const token = camp.adAccount.accessToken;
    const currency = camp.adAccount.currency || "VND";
    const canCallFb = isLive && Boolean(token && camp.adAccount.fbAccountId);

    if (schedule.action === "TURN_ON_ALL" && camp.status === "PAUSED") {
      if (canCallFb && token) {
        const ok = await resumeFacebookCampaign(camp.id, token);
        if (!ok) continue;
      }
      await db.campaign.update({
        where: { id: camp.id },
        data: { status: "ACTIVE" },
      });
      affectedCount++;
    } else if (schedule.action === "INCREASE_15" && camp.status === "ACTIVE") {
      if (camp.roas > 0 && camp.roas < 2.0) continue;
      const newBudget = Math.round(camp.budget * 1.15);
      if (canCallFb && token) {
        const ok = await updateFacebookCampaignBudget(camp.id, newBudget, token, currency);
        if (!ok) continue;
      }
      await db.campaign.update({
        where: { id: camp.id },
        data: { budget: newBudget },
      });
      affectedCount++;
    } else if (schedule.action === "STOP_80" && camp.status === "ACTIVE") {
      if (camp.budget > 0 && camp.spend >= camp.budget * 0.8) {
        if (canCallFb && token) {
          const ok = await pauseFacebookCampaign(camp.id, token);
          if (!ok) continue;
        }
        await db.campaign.update({
          where: { id: camp.id },
          data: { status: "PAUSED" },
        });
        affectedCount++;
        alertsToCreate.push({
          type: "WARNING",
          title: `Lịch trình "${schedule.name}" đã tạm dừng chiến dịch`,
          message: `Đã dừng "${camp.name}" do chi tiêu (${camp.spend.toLocaleString()} đ) chạm ngưỡng 80% ngân sách ngày.`,
          campaignId: camp.id,
        });
      }
    } else if (schedule.action === "TURN_OFF_INEFFICIENT" && camp.status === "ACTIVE") {
      const isInefficient =
        camp.cpa > 50000 || (camp.spend > 0 && camp.roas > 0 && camp.roas < 1.5);
      if (isInefficient) {
        if (canCallFb && token) {
          const ok = await pauseFacebookCampaign(camp.id, token);
          if (!ok) continue;
        }
        await db.campaign.update({
          where: { id: camp.id },
          data: { status: "PAUSED" },
        });
        affectedCount++;
        alertsToCreate.push({
          type: "DANGER",
          title: `Tắt chiến dịch kém hiệu quả theo lịch`,
          message: `Lịch trình "${schedule.name}" đã tắt "${camp.name}" (CPA: ${camp.cpa.toLocaleString()} đ, ROAS: ${camp.roas}x).`,
          campaignId: camp.id,
        });
      }
    }
  }

  const logTarget = `Lịch trình ${schedule.time} - ${schedule.name}`;
  logsToCreate.push({
    action: "Chạy lịch trình",
    target: logTarget,
    status: "SUCCESS",
    message: `Thực thi lịch trình "${schedule.name}" (${schedule.time}) thành công — tác động ${affectedCount} chiến dịch.`,
  });

  if (alertsToCreate.length === 0) {
    alertsToCreate.push({
      type: "SUCCESS",
      title: `Thực thi lịch trình: ${schedule.name}`,
      message: `Khung giờ ${schedule.time}: đã kiểm tra toàn bộ hệ thống và áp dụng lên ${affectedCount} chiến dịch.`,
    });
  }

  await db.systemLog.createMany({ data: logsToCreate });
  await db.systemAlert.createMany({ data: alertsToCreate });

  return { affectedCount };
}

/**
 * Tự động kiểm tra và chạy các lịch trình đến giờ (theo múi giờ Việt Nam UTC+7, cửa sổ ±10 phút)
 * Đảm bảo mỗi lịch trình chỉ tự động chạy tối đa 1 lần trong ngày.
 */
export async function executeDueSchedules() {
  const enabledSchedules = await db.systemSchedule.findMany({
    where: { enabled: true },
  });
  if (enabledSchedules.length === 0) return 0;

  const now = new Date();
  const vnTimeStr = now.toLocaleTimeString("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const [curH, curM] = vnTimeStr.split(":").map(Number);
  const currentMinutes = curH * 60 + curM;

  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);

  let executedCount = 0;

  for (const sched of enabledSchedules) {
    const parts = sched.time.split(":").map(Number);
    if (parts.length !== 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) continue;
    const schedMinutes = parts[0] * 60 + parts[1];

    if (Math.abs(currentMinutes - schedMinutes) <= 10) {
      const logTarget = `Lịch trình ${sched.time} - ${sched.name}`;
      const alreadyRanToday = await db.systemLog.findFirst({
        where: {
          action: "Chạy lịch trình",
          target: logTarget,
          time: { gte: startOfDay },
        },
      });

      if (!alreadyRanToday) {
        await executeScheduleAction(sched);
        executedCount++;
      }
    }
  }

  return executedCount;
}
