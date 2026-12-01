import { db } from "@/lib/db";

let tableChecked = false;

/**
 * Đảm bảo bảng campaign_snapshots luôn tồn tại trong PostgreSQL kể cả khi người dùng
 * chưa kịp chạy `prisma db push` thủ công sau khi cập nhật code.
 */
export async function ensureSnapshotTable() {
  if (tableChecked) return;
  try {
    await db.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "campaign_snapshots" (
        "id" TEXT NOT NULL,
        "campaignId" TEXT NOT NULL,
        "spend" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "revenue" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "impressions" INTEGER NOT NULL DEFAULT 0,
        "clicks" INTEGER NOT NULL DEFAULT 0,
        "conversions" INTEGER NOT NULL DEFAULT 0,
        "cpa" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "roas" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "campaign_snapshots_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "campaign_snapshots_campaignId_fkey"
          FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id")
          ON DELETE CASCADE ON UPDATE CASCADE
      );
    `);
    await db.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS "campaign_snapshots_recordedAt_idx" ON "campaign_snapshots"("recordedAt");`
    );
    await db.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS "campaign_snapshots_campaignId_recordedAt_idx" ON "campaign_snapshots"("campaignId", "recordedAt");`
    );
    tableChecked = true;
  } catch (error) {
    console.warn("[Snapshots] Không thể kiểm tra bảng tự động:", error);
  }
}

export type TimeRange = "24h" | "7d" | "30d";

export interface ChartDataPoint {
  label: string;
  Spend: number;
  Revenue: number;
  ROAS: number;
}

export interface DashboardDeltas {
  spendPct: number | null;
  revenuePct: number | null;
  roasPct: number | null;
  cpaPct: number | null;
}

/**
 * Truy vấn dữ liệu biểu đồ theo khoảng thời gian (24h, 7d, 30d) và tính % thay đổi so với hôm qua từ DB thật.
 */
export async function getSnapshotAnalytics(range: TimeRange = "24h"): Promise<{
  points: ChartDataPoint[];
  deltas: DashboardDeltas;
}> {
  try {
    await ensureSnapshotTable();

    const now = new Date();
    const hoursBack = range === "24h" ? 24 : range === "7d" ? 24 * 7 : 24 * 30;
    const since = new Date(now.getTime() - hoursBack * 3600 * 1000);

    const snapshots = await db.campaignSnapshot.findMany({
      where: { recordedAt: { gte: since } },
      orderBy: { recordedAt: "asc" },
    });

    // Gom nhóm theo khung giờ (với 24h) hoặc theo ngày (với 7d / 30d)
    // Với mỗi bucket + mỗi campaignId, lấy bản ghi mới nhất của campaign đó trong bucket rồi cộng dồn các campaign
    const bucketCampaignMap = new Map<
      string,
      Map<string, { spend: number; revenue: number; conversions: number }>
    >();

    for (const snap of snapshots) {
      const d = new Date(snap.recordedAt);
      const bucketKey =
        range === "24h"
          ? d.toLocaleTimeString("vi-VN", {
              timeZone: "Asia/Ho_Chi_Minh",
              hour: "2-digit",
              minute: "2-digit",
              hour12: false,
            })
          : d.toLocaleDateString("vi-VN", {
              timeZone: "Asia/Ho_Chi_Minh",
              day: "2-digit",
              month: "2-digit",
            });

      if (!bucketCampaignMap.has(bucketKey)) {
        bucketCampaignMap.set(bucketKey, new Map());
      }
      bucketCampaignMap.get(bucketKey)!.set(snap.campaignId, {
        spend: snap.spend,
        revenue: snap.revenue,
        conversions: snap.conversions,
      });
    }

    const points: ChartDataPoint[] = [];
    for (const [label, campMap] of bucketCampaignMap.entries()) {
      let sumSpend = 0;
      let sumRevenue = 0;
      for (const v of campMap.values()) {
        sumSpend += v.spend;
        sumRevenue += v.revenue;
      }
      points.push({
        label,
        Spend: Math.round(sumSpend),
        Revenue: Math.round(sumRevenue),
        ROAS: sumSpend > 0 ? parseFloat((sumRevenue / sumSpend).toFixed(2)) : 0,
      });
    }

    // Tính % biến động hôm nay so với hôm qua
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const startOfYesterday = new Date(startOfToday.getTime() - 24 * 3600 * 1000);

    const yesterdaySnaps = await db.campaignSnapshot.findMany({
      where: {
        recordedAt: {
          gte: startOfYesterday,
          lt: startOfToday,
        },
      },
      orderBy: { recordedAt: "asc" },
    });

    let deltas: DashboardDeltas = {
      spendPct: null,
      revenuePct: null,
      roasPct: null,
      cpaPct: null,
    };

    if (yesterdaySnaps.length > 0) {
      const latestYesterdayByCamp = new Map<
        string,
        { spend: number; revenue: number; conversions: number }
      >();
      for (const s of yesterdaySnaps) {
        latestYesterdayByCamp.set(s.campaignId, {
          spend: s.spend,
          revenue: s.revenue,
          conversions: s.conversions,
        });
      }

      let ySpend = 0;
      let yRevenue = 0;
      let yConv = 0;
      for (const v of latestYesterdayByCamp.values()) {
        ySpend += v.spend;
        yRevenue += v.revenue;
        yConv += v.conversions;
      }
      const yRoas = ySpend > 0 ? yRevenue / ySpend : 0;
      const yCpa = yConv > 0 ? ySpend / yConv : 0;

      // Lấy số hiện tại từ bảng campaigns đang chạy
      const activeCamps = await db.campaign.findMany({
        where: { status: "ACTIVE" },
        select: { spend: true, revenue: true, conversions: true },
      });
      const tSpend = activeCamps.reduce((acc, c) => acc + c.spend, 0);
      const tRevenue = activeCamps.reduce((acc, c) => acc + c.revenue, 0);
      const tConv = activeCamps.reduce((acc, c) => acc + c.conversions, 0);
      const tRoas = tSpend > 0 ? tRevenue / tSpend : 0;
      const tCpa = tConv > 0 ? tSpend / tConv : 0;

      const calcPct = (curr: number, prev: number) =>
        prev > 0 ? parseFloat((((curr - prev) / prev) * 100).toFixed(1)) : null;

      deltas = {
        spendPct: calcPct(tSpend, ySpend),
        revenuePct: calcPct(tRevenue, yRevenue),
        roasPct: calcPct(tRoas, yRoas),
        cpaPct: calcPct(tCpa, yCpa),
      };
    }

    return { points, deltas };
  } catch (error) {
    console.error("[Snapshots] Lỗi truy vấn dữ liệu biểu đồ:", error);
    return {
      points: [],
      deltas: { spendPct: null, revenuePct: null, roasPct: null, cpaPct: null },
    };
  }
}
