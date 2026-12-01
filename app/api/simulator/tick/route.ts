import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  type AlertType,
  type CampaignStatus,
  type LogStatus,
  type MetricType,
  type RuleOperator,
} from "@prisma/client";
import { requireCronOrEditor } from "@/lib/api-auth";
import {
  ADS_MUTATIONS_DISABLED,
  syncFacebookCampaigns,
  pauseFacebookCampaign,
  resumeFacebookCampaign,
  updateFacebookCampaignBudget,
} from "@/lib/facebook-api";
import { executeDueSchedules } from "@/lib/schedule-runner";
import { notifyCriticalAlerts } from "@/lib/notifications";
import { ensureSnapshotTable } from "@/lib/snapshots";

function readMetricValue(
  metric: MetricType,
  stats: {
    cpa: number;
    roas: number;
    spend: number;
    revenue: number;
    clicks: number;
    impressions: number;
  }
): number {
  switch (metric) {
    case "CPA":
      return stats.cpa;
    case "ROAS":
      return stats.roas;
    case "SPEND":
      return stats.spend;
    case "REVENUE":
      return stats.revenue;
    case "CLICKS":
      return stats.clicks;
    case "IMPRESSIONS":
      return stats.impressions;
    default:
      return 0;
  }
}

function isRuleTriggered(operator: RuleOperator, metricValue: number, threshold: number): boolean {
  if (operator === "GREATER_THAN") return metricValue > threshold;
  if (operator === "LESS_THAN") return metricValue < threshold;
  if (operator === "EQUAL") return metricValue === threshold;
  return false;
}

function formatMetric(metric: MetricType, val: number): string {
  if (metric === "ROAS") return `${val}x`;
  if (metric === "CPA" || metric === "SPEND" || metric === "REVENUE") {
    return `${val.toLocaleString()} đ`;
  }
  return val.toLocaleString();
}

async function runTick(request: Request) {
  try {
    const { errorResponse } = await requireCronOrEditor(request);
    if (errorResponse) return errorResponse;

    const isLive = process.env.FACEBOOK_MODE === "live";
    await ensureSnapshotTable();

    // 1. Tự động kiểm tra và thực thi các Lịch trình hệ thống đến giờ (nếu có)
    const executedSchedules = await executeDueSchedules();

    // 2. Lấy danh sách log điều chỉnh ngân sách trong 60 phút gần nhất để chống scale lặp ở chế độ Live
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const recentBudgetLogs = isLive
      ? await db.systemLog.findMany({
          where: {
            time: { gte: oneHourAgo },
            status: "SUCCESS",
            action: { in: ["Tăng ngân sách", "Giảm ngân sách", "Auto Scale"] },
          },
          select: { target: true },
        })
      : [];
    const recentlyScaledTargets = new Set(recentBudgetLogs.map((l) => l.target));

    if (isLive) {
      const adAccounts = await db.adAccount.findMany({
        where: {
          status: "ACTIVE",
          fbAccountId: { not: null },
          accessToken: { not: null },
        },
      });

      if (adAccounts.length === 0) {
        return NextResponse.json(
          { success: false, error: "Chưa cấu hình tài khoản BM thật (act_xxx & Access Token)." },
          { status: 400 }
        );
      }

      for (const account of adAccounts) {
        await syncFacebookCampaigns(account.id);
      }
    }

    const campaigns = await db.campaign.findMany({
      where: { status: { in: ["ACTIVE", "PAUSED"] } },
      include: {
        adAccount: true,
        campaignRules: {
          include: {
            rule: true,
          },
        },
      },
    });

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
    const snapshotsToCreate: Array<{
      campaignId: string;
      spend: number;
      revenue: number;
      impressions: number;
      clicks: number;
      conversions: number;
      cpa: number;
      roas: number;
    }> = [];

    for (const campaign of campaigns) {
      const account = campaign.adAccount;
      const currency = account.currency || "VND";
      const minBudget = currency.toUpperCase() === "VND" ? 50000 : 5;
      const canSyncFb = isLive && Boolean(account.accessToken && account.fbAccountId);

      // Tính toán chỉ số (Live giữ số vừa sync từ FB; Simulator cộng thêm biến động cho camp ACTIVE)
      let newImpressions = campaign.impressions;
      let newClicks = campaign.clicks;
      let newSpend = campaign.spend;
      let newConversions = campaign.conversions;
      let newRevenue = campaign.revenue;
      let newCpa = campaign.cpa;
      let newRoas = campaign.roas;

      if (!isLive && campaign.status === "ACTIVE") {
        const addedImpressions = Math.floor(Math.random() * 8000) + 2000;
        const ctr = 0.015 + Math.random() * 0.01;
        const addedClicks = Math.floor(addedImpressions * ctr);
        const cpc = 2500 + Math.random() * 2000;
        const addedSpend = Math.floor(addedClicks * cpc);
        const convRate = 0.004 + Math.random() * 0.008;
        const addedConversions = Math.floor(addedClicks * convRate);
        const addedRevenue = addedConversions * 120000;

        newImpressions += addedImpressions;
        newClicks += addedClicks;
        newSpend += addedSpend;
        newConversions += addedConversions;
        newRevenue += addedRevenue;
        newCpa = newConversions > 0 ? Math.round(newSpend / newConversions) : campaign.cpa;
        newRoas = newSpend > 0 ? parseFloat((newRevenue / newSpend).toFixed(2)) : campaign.roas;
      }

      let updatedStatus: CampaignStatus = campaign.status;
      let updatedBudget = campaign.budget;

      // Quét toàn bộ quy tắc gán cho chiến dịch
      for (const cr of campaign.campaignRules) {
        const rule = cr.rule;
        if (!rule || !rule.status) continue;

        const metricValue = readMetricValue(rule.triggerMetric, {
          cpa: newCpa,
          roas: newRoas,
          spend: newSpend,
          revenue: newRevenue,
          clicks: newClicks,
          impressions: newImpressions,
        });

        // Bỏ qua điều kiện CPA/ROAS nếu chiến dịch chưa phát sinh dữ liệu tương ứng
        if ((rule.triggerMetric === "CPA" || rule.triggerMetric === "ROAS") && metricValue <= 0) {
          continue;
        }

        if (!isRuleTriggered(rule.operator, metricValue, rule.value)) continue;

        const metricLabel = `${rule.triggerMetric} (${formatMetric(rule.triggerMetric, metricValue)})`;
        const thresholdLabel = formatMetric(rule.triggerMetric, rule.value);

        // Chế độ chỉ đọc: chỉ cho phép hành động ALERT, chặn toàn bộ bật/tắt & tăng/giảm ngân sách
        if (ADS_MUTATIONS_DISABLED && rule.action !== "ALERT") {
          continue;
        }

        // 1. TURN_ON: Bật lại chiến dịch đang PAUSED
        if (rule.action === "TURN_ON" && updatedStatus === "PAUSED") {
          if (canSyncFb && account.accessToken) {
            const ok = await resumeFacebookCampaign(campaign.id, account.accessToken);
            if (!ok) {
              logsToCreate.push({
                action: "Bật chiến dịch",
                target: campaign.name,
                status: "FAILED",
                message: `Lỗi gọi Facebook API khi bật chiến dịch "${campaign.name}".`,
              });
              continue;
            }
          }
          updatedStatus = "ACTIVE";
          alertsToCreate.push({
            type: "SUCCESS",
            title: "Tự động bật chiến dịch",
            message: `Đã bật lại chiến dịch "${campaign.name}" theo quy tắc "${rule.name}" (${metricLabel}).`,
            campaignId: campaign.id,
          });
          logsToCreate.push({
            action: "Bật chiến dịch",
            target: campaign.name,
            status: "SUCCESS",
            message: `Bật chiến dịch "${campaign.name}" thành công do thỏa điều kiện ${metricLabel}.`,
          });
        }
        // 2. TURN_OFF: Tắt chiến dịch đang ACTIVE
        else if (rule.action === "TURN_OFF" && updatedStatus === "ACTIVE") {
          if (canSyncFb && account.accessToken) {
            const ok = await pauseFacebookCampaign(campaign.id, account.accessToken);
            if (!ok) {
              logsToCreate.push({
                action: "Tắt chiến dịch",
                target: campaign.name,
                status: "FAILED",
                message: `Lỗi gọi Facebook API khi tắt chiến dịch "${campaign.name}".`,
              });
              continue;
            }
          }
          updatedStatus = "PAUSED";
          alertsToCreate.push({
            type: "DANGER",
            title: "Tự động tắt chiến dịch",
            message: `Đã tắt chiến dịch "${campaign.name}" do ${metricLabel} chạm ngưỡng (${thresholdLabel}).`,
            campaignId: campaign.id,
          });
          logsToCreate.push({
            action: "Tắt chiến dịch",
            target: campaign.name,
            status: "SUCCESS",
            message: `Tắt chiến dịch "${campaign.name}" do ${metricLabel} vượt ngưỡng quy tắc (${thresholdLabel}).`,
          });
        }
        // 3. INCREASE_BUDGET: Tăng ngân sách %
        else if (rule.action === "INCREASE_BUDGET" && updatedStatus === "ACTIVE") {
          if (isLive && recentlyScaledTargets.has(campaign.name)) continue;

          const pct = rule.actionValue || 15;
          const oldBudget = updatedBudget;
          const targetBudget = oldBudget + Math.round((oldBudget * pct) / 100);

          if (canSyncFb && account.accessToken) {
            const ok = await updateFacebookCampaignBudget(
              campaign.id,
              targetBudget,
              account.accessToken,
              currency
            );
            if (!ok) {
              logsToCreate.push({
                action: "Tăng ngân sách",
                target: campaign.name,
                status: "FAILED",
                message: `Lỗi gọi Facebook API khi tăng ngân sách cho "${campaign.name}".`,
              });
              continue;
            }
          }

          updatedBudget = targetBudget;
          recentlyScaledTargets.add(campaign.name);
          alertsToCreate.push({
            type: "INFO",
            title: "Tự động tăng ngân sách",
            message: `Chiến dịch "${campaign.name}" tăng ngân sách từ ${oldBudget.toLocaleString()} lên ${updatedBudget.toLocaleString()} (+${pct}%) nhờ ${metricLabel}.`,
            campaignId: campaign.id,
          });
          logsToCreate.push({
            action: "Tăng ngân sách",
            target: campaign.name,
            status: "SUCCESS",
            message: `Tăng ngân sách "${campaign.name}" từ ${oldBudget.toLocaleString()} lên ${updatedBudget.toLocaleString()} (+${pct}%).`,
          });
        }
        // 4. DECREASE_BUDGET: Giảm ngân sách %
        else if (rule.action === "DECREASE_BUDGET" && updatedStatus === "ACTIVE") {
          if (isLive && recentlyScaledTargets.has(campaign.name)) continue;

          const pct = rule.actionValue || 15;
          const oldBudget = updatedBudget;
          const targetBudget = Math.max(
            minBudget,
            oldBudget - Math.round((oldBudget * pct) / 100)
          );

          if (targetBudget < oldBudget) {
            if (canSyncFb && account.accessToken) {
              const ok = await updateFacebookCampaignBudget(
                campaign.id,
                targetBudget,
                account.accessToken,
                currency
              );
              if (!ok) {
                logsToCreate.push({
                  action: "Giảm ngân sách",
                  target: campaign.name,
                  status: "FAILED",
                  message: `Lỗi gọi Facebook API khi giảm ngân sách cho "${campaign.name}".`,
                });
                continue;
              }
            }

            updatedBudget = targetBudget;
            recentlyScaledTargets.add(campaign.name);
            alertsToCreate.push({
              type: "WARNING",
              title: "Tự động giảm ngân sách",
              message: `Chiến dịch "${campaign.name}" giảm ngân sách từ ${oldBudget.toLocaleString()} xuống ${updatedBudget.toLocaleString()} (-${pct}%) do ${metricLabel}.`,
              campaignId: campaign.id,
            });
            logsToCreate.push({
              action: "Giảm ngân sách",
              target: campaign.name,
              status: "SUCCESS",
              message: `Giảm ngân sách "${campaign.name}" từ ${oldBudget.toLocaleString()} xuống ${updatedBudget.toLocaleString()} (-${pct}%).`,
            });
          }
        }
        // 5. AUTO_SCALE: Tăng ngân sách phân tầng thông minh theo ROAS
        else if (rule.action === "AUTO_SCALE" && updatedStatus === "ACTIVE") {
          if (isLive && recentlyScaledTargets.has(campaign.name)) continue;

          const pct = newRoas >= 3.5 ? 20 : newRoas >= 2.5 ? 15 : rule.actionValue || 10;
          const oldBudget = updatedBudget;
          const targetBudget = oldBudget + Math.round((oldBudget * pct) / 100);

          if (canSyncFb && account.accessToken) {
            const ok = await updateFacebookCampaignBudget(
              campaign.id,
              targetBudget,
              account.accessToken,
              currency
            );
            if (!ok) {
              logsToCreate.push({
                action: "Auto Scale",
                target: campaign.name,
                status: "FAILED",
                message: `Lỗi gọi Facebook API khi Auto Scale cho "${campaign.name}".`,
              });
              continue;
            }
          }

          updatedBudget = targetBudget;
          recentlyScaledTargets.add(campaign.name);
          alertsToCreate.push({
            type: "SUCCESS",
            title: "Auto Scale ngân sách thông minh",
            message: `Đã scale "${campaign.name}" thêm +${pct}% (${oldBudget.toLocaleString()} → ${updatedBudget.toLocaleString()}) với ROAS ${newRoas}x.`,
            campaignId: campaign.id,
          });
          logsToCreate.push({
            action: "Auto Scale",
            target: campaign.name,
            status: "SUCCESS",
            message: `Auto Scale +${pct}% cho "${campaign.name}" (ROAS ${newRoas}x).`,
          });
        }
        // 6. ALERT: Chỉ gửi cảnh báo theo dõi
        else if (rule.action === "ALERT" && updatedStatus === "ACTIVE") {
          alertsToCreate.push({
            type: "WARNING",
            title: `Cảnh báo quy tắc: ${rule.name}`,
            message: `Chiến dịch "${campaign.name}" ghi nhận ${metricLabel} chạm mốc kiểm tra (${thresholdLabel}).`,
            campaignId: campaign.id,
          });
          logsToCreate.push({
            action: "Gửi cảnh báo",
            target: campaign.name,
            status: "SUCCESS",
            message: `Gửi cảnh báo quy tắc "${rule.name}" cho "${campaign.name}" (${metricLabel}).`,
          });
        }
      }

      // Kiểm tra chi tiêu vượt 90% ngân sách ngày
      if (updatedStatus === "ACTIVE" && updatedBudget > 0 && newSpend >= updatedBudget * 0.9) {
        alertsToCreate.push({
          type: "DANGER",
          title: "Chi tiêu vượt 90% ngân sách ngày",
          message: `Chiến dịch "${campaign.name}" đã tiêu ${newSpend.toLocaleString()} / ${updatedBudget.toLocaleString()} (${Math.round(
            (newSpend / updatedBudget) * 100
          )}%).`,
          campaignId: campaign.id,
        });
      }

      // Lưu lại vào DB
      await db.campaign.update({
        where: { id: campaign.id },
        data: {
          impressions: newImpressions,
          clicks: newClicks,
          spend: newSpend,
          conversions: newConversions,
          revenue: newRevenue,
          cpa: newCpa,
          roas: newRoas,
          status: updatedStatus,
          budget: updatedBudget,
        },
      });

      if (updatedStatus === "ACTIVE" || campaign.status === "ACTIVE") {
        snapshotsToCreate.push({
          campaignId: campaign.id,
          spend: newSpend,
          revenue: newRevenue,
          impressions: newImpressions,
          clicks: newClicks,
          conversions: newConversions,
          cpa: newCpa,
          roas: newRoas,
        });
      }
    }

    if (snapshotsToCreate.length > 0) {
      await db.campaignSnapshot.createMany({ data: snapshotsToCreate });
    }

    if (alertsToCreate.length > 0) {
      await db.systemAlert.createMany({ data: alertsToCreate });
      await notifyCriticalAlerts(alertsToCreate);
    }
    if (logsToCreate.length > 0) {
      await db.systemLog.createMany({ data: logsToCreate });
    }

    return NextResponse.json({
      success: true,
      mode: isLive ? "live" : "simulator",
      executedSchedules,
      alertsCreated: alertsToCreate.length,
      logsCreated: logsToCreate.length,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    console.error("Tick error:", error);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return runTick(request);
}

export async function POST(request: Request) {
  return runTick(request);
}
