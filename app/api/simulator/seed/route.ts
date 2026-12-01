import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/api-auth";
import { ensureSnapshotTable } from "@/lib/snapshots";

async function runSeed() {
  await ensureSnapshotTable();

  // 1. Clear existing AutoAds data in correct dependency order
  await db.campaignSnapshot.deleteMany({});
  await db.campaignRule.deleteMany({});
  await db.automationRule.deleteMany({});
  await db.campaign.deleteMany({});
  await db.adAccount.deleteMany({});
  await db.systemSchedule.deleteMany({});
  await db.systemAlert.deleteMany({});
  await db.systemLog.deleteMany({});

  // 2. Seed Ad Accounts
  const bm01 = await db.adAccount.create({
    data: {
      id: "bm01",
      name: "BM 01 - Chính",
      status: "ACTIVE",
      balance: 150000000,
      currency: "VND",
    },
  });

  const bm02 = await db.adAccount.create({
    data: {
      id: "bm02",
      name: "BM 02 - Dự phòng",
      status: "ACTIVE",
      balance: 50000000,
      currency: "VND",
    },
  });

  const bm03 = await db.adAccount.create({
    data: {
      id: "bm03",
      name: "BM 03 - Test",
      status: "PAUSED",
      balance: 10000000,
      currency: "VND",
    },
  });

  // 3. Seed Campaigns
  const c1 = await db.campaign.create({
    data: {
      id: "c1",
      adAccountId: bm01.id,
      name: "CBO - Remarketing 01",
      status: "ACTIVE",
      budgetType: "CBO",
      budget: 1000000,
      spend: 980000,
      impressions: 250000,
      clicks: 5000,
      conversions: 28,
      revenue: 3381000, // calculated from budget & spend to make ROAS ~ 3.45
      cpa: 35000,
      roas: 3.45,
    },
  });

  const c2 = await db.campaign.create({
    data: {
      id: "c2",
      adAccountId: bm01.id,
      name: "CBO - Interest 02",
      status: "ACTIVE",
      budgetType: "CBO",
      budget: 1500000,
      spend: 1450000,
      impressions: 300000,
      clicks: 6000,
      conversions: 32,
      revenue: 4074500, // calculated to make ROAS ~ 2.81
      cpa: 45312,
      roas: 2.81,
    },
  });

  const c3 = await db.campaign.create({
    data: {
      id: "c3",
      adAccountId: bm02.id,
      name: "CBO - Lookalike 01",
      status: "ACTIVE",
      budgetType: "CBO",
      budget: 800000,
      spend: 760000,
      impressions: 180000,
      clicks: 3600,
      conversions: 19,
      revenue: 2439600, // ROAS ~ 3.21
      cpa: 40000,
      roas: 3.21,
    },
  });

  const c4 = await db.campaign.create({
    data: {
      id: "c4",
      adAccountId: bm03.id,
      name: "CBO - Test 03",
      status: "PAUSED",
      budgetType: "CBO",
      budget: 500000,
      spend: 0,
      impressions: 0,
      clicks: 0,
      conversions: 0,
      revenue: 0,
      cpa: 0,
      roas: 0,
    },
  });

  const c5 = await db.campaign.create({
    data: {
      id: "c5",
      adAccountId: bm01.id,
      name: "CBO - Conversion 01",
      status: "ACTIVE",
      budgetType: "CBO",
      budget: 2000000,
      spend: 1960000,
      impressions: 420000,
      clicks: 8400,
      conversions: 51,
      revenue: 7350000, // ROAS ~ 3.75
      cpa: 38431,
      roas: 3.75,
    },
  });

  // 4. Seed Automation Rules
  const r1 = await db.automationRule.create({
    data: {
      id: "r1",
      name: "Tăng ngân sách +15% mỗi 24h",
      status: true,
      triggerMetric: "ROAS",
      operator: "GREATER_THAN",
      value: 2.5,
      action: "INCREASE_BUDGET",
      actionValue: 15,
    },
  });

  const r2 = await db.automationRule.create({
    data: {
      id: "r2",
      name: "Tăng ngân sách +10% mỗi 24h",
      status: true,
      triggerMetric: "ROAS",
      operator: "GREATER_THAN",
      value: 2.0,
      action: "INCREASE_BUDGET",
      actionValue: 10,
    },
  });

  const r3 = await db.automationRule.create({
    data: {
      id: "r3",
      name: "Giữ nguyên",
      status: true,
      triggerMetric: "CPA",
      operator: "LESS_THAN",
      value: 40000,
      action: "ALERT",
      actionValue: 0,
    },
  });

  const r4 = await db.automationRule.create({
    data: {
      id: "r4",
      name: "CPA cao hơn 50,000 đ",
      status: true,
      triggerMetric: "CPA",
      operator: "GREATER_THAN",
      value: 50000,
      action: "TURN_OFF",
      actionValue: 0,
    },
  });

  const r5 = await db.automationRule.create({
    data: {
      id: "r5",
      name: "Tăng ngân sách +20% mỗi 24h",
      status: true,
      triggerMetric: "ROAS",
      operator: "GREATER_THAN",
      value: 3.0,
      action: "INCREASE_BUDGET",
      actionValue: 20,
    },
  });

  // 5. Connect Campaigns with Rules
  await db.campaignRule.createMany({
    data: [
      { campaignId: c1.id, ruleId: r1.id },
      { campaignId: c2.id, ruleId: r2.id },
      { campaignId: c3.id, ruleId: r3.id },
      { campaignId: c4.id, ruleId: r4.id },
      { campaignId: c5.id, ruleId: r5.id },
    ],
  });

  // 6. Seed Schedules
  await db.systemSchedule.createMany({
    data: [
      {
        id: "s1",
        time: "07:00",
        name: "Bật chiến dịch",
        description: "Tất cả chiến dịch",
        action: "TURN_ON_ALL",
        enabled: true,
      },
      {
        id: "s2",
        time: "11:30",
        name: "Tăng ngân sách",
        description: "Tăng 15% ngân sách",
        action: "INCREASE_15",
        enabled: true,
      },
      {
        id: "s3",
        time: "18:00",
        name: "Giới hạn chi tiêu",
        description: "Dừng khi vượt 80% ngân sách ngày",
        action: "STOP_80",
        enabled: true,
      },
      {
        id: "s4",
        time: "23:30",
        name: "Tắt chiến dịch",
        description: "Tắt chiến dịch không hiệu quả",
        action: "TURN_OFF_INEFFICIENT",
        enabled: true,
      },
    ],
  });

  // 7. Seed System Alerts
  await db.systemAlert.createMany({
    data: [
      {
        id: "a1",
        type: "DANGER",
        title: "Chi tiêu vượt ngưỡng",
        message: "Chiến dịch CBO - Interest 02 đã vượt 90% ngân sách ngày",
        campaignId: c2.id,
        createdAt: new Date(Date.now() - 2 * 60000), // 2 min ago
      },
      {
        id: "a2",
        type: "WARNING",
        title: "CPA cao",
        message: "Chiến dịch CBO - Test 03 có CPA cao hơn 50,000 đ trong 2 giờ liên tiếp",
        campaignId: c4.id,
        createdAt: new Date(Date.now() - 15 * 60000), // 15 min ago
      },
      {
        id: "a3",
        type: "INFO",
        title: "Tăng ngân sách",
        message: "CBO - Remarketing 01 sẽ được tăng ngân sách lên 1,150,000 đ lúc 11:30",
        campaignId: c1.id,
        createdAt: new Date(Date.now() - 45 * 60000), // 45 min ago
      },
    ],
  });

  // 8. Seed Logs
  await db.systemLog.createMany({
    data: [
      {
        time: new Date(Date.now() - 10 * 60000),
        action: "Tăng ngân sách",
        target: "CBO - Remarketing 01",
        status: "SUCCESS",
        message: "Tăng ngân sách cho CBO - Remarketing 01 từ 1,000,000 đ lên 1,150,000 đ",
      },
      {
        time: new Date(Date.now() - 12 * 60000),
        action: "Kiểm tra hiệu quả",
        target: "CBO - Interest 02",
        status: "SUCCESS",
        message: "Kiểm tra hiệu quả chiến dịch - CBO - Interest 02",
      },
      {
        time: new Date(Date.now() - 15 * 60000),
        action: "Tắt chiến dịch",
        target: "CBO - Test 03",
        status: "SUCCESS",
        message: "Tắt chiến dịch CBO - Test 03 do CPA cao hơn ngưỡng",
      },
    ],
  });

  // 9. Seed Historical Snapshots (14 ngày gần nhất + các mốc giờ trong 24h qua)
  const seededActiveCamps = [c1, c2, c3, c5];
  const snapshotsToSeed: Array<{
    campaignId: string;
    spend: number;
    revenue: number;
    impressions: number;
    clicks: number;
    conversions: number;
    cpa: number;
    roas: number;
    recordedAt: Date;
  }> = [];

  const nowMs = Date.now();

  // 14 ngày trước đến hôm qua (mỗi ngày 1 điểm chốt lúc 23:00)
  for (let dayOffset = 14; dayOffset >= 1; dayOffset--) {
    const pointTime = new Date(nowMs - dayOffset * 24 * 3600 * 1000);
    const dayFactor = 0.65 + ((15 - dayOffset) / 15) * 0.25; // Xu hướng tăng trưởng tự nhiên

    for (const camp of seededActiveCamps) {
      const jitter = 0.92 + ((dayOffset * 7 + camp.id.charCodeAt(1)) % 17) * 0.01;
      const spend = Math.round(camp.spend * dayFactor * jitter);
      const revenue = Math.round(camp.revenue * dayFactor * (jitter + 0.03));
      const conversions = Math.max(1, Math.round(camp.conversions * dayFactor));
      const impressions = Math.round(camp.impressions * dayFactor);
      const clicks = Math.round(camp.clicks * dayFactor);
      const cpa = Math.round(spend / conversions);
      const roas = spend > 0 ? parseFloat((revenue / spend).toFixed(2)) : 0;

      snapshotsToSeed.push({
        campaignId: camp.id,
        spend,
        revenue,
        impressions,
        clicks,
        conversions,
        cpa,
        roas,
        recordedAt: pointTime,
      });
    }
  }

  // Các mốc giờ tính từ đầu ngày hôm nay đến hiện tại để không ghi đè mốc chốt ngày hôm qua
  const startOfTodayMs = new Date().setHours(0, 0, 0, 0);
  const elapsedMsToday = Math.max(3600 * 1000, nowMs - startOfTodayMs);
  const pointCountToday = 8;
  for (let i = 1; i <= pointCountToday; i++) {
    const progress = i / pointCountToday;
    const pointTime = new Date(startOfTodayMs + Math.round((elapsedMsToday * i) / pointCountToday));

    for (const camp of seededActiveCamps) {
      const spend = Math.round(camp.spend * progress);
      const revenue = Math.round(camp.revenue * progress);
      const conversions = Math.max(1, Math.round(camp.conversions * progress));
      const impressions = Math.round(camp.impressions * progress);
      const clicks = Math.round(camp.clicks * progress);
      const cpa = Math.round(spend / conversions);
      const roas = spend > 0 ? parseFloat((revenue / spend).toFixed(2)) : 0;

      snapshotsToSeed.push({
        campaignId: camp.id,
        spend,
        revenue,
        impressions,
        clicks,
        conversions,
        cpa,
        roas,
        recordedAt: pointTime,
      });
    }
  }

  await db.campaignSnapshot.createMany({ data: snapshotsToSeed });

  return { success: true };
}

export async function POST() {
  try {
    const { errorResponse } = await requireAdmin();
    if (errorResponse) return errorResponse;

    const res = await runSeed();
    return NextResponse.json(res);
  } catch (error: any) {
    console.error("Seeding error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
