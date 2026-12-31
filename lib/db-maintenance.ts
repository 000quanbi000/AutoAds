import { db } from "@/lib/db";
import { getAppSettings } from "@/lib/app-settings";

/**
 * Tự động dọn dẹp dữ liệu lịch sử cũ (CampaignSnapshot, SystemLog, SystemAlert)
 * theo ngưỡng cấu hình động trong AppSettings để giữ NeonDB luôn gọn nhẹ & nhanh.
 */
export async function pruneOldDatabaseRecords(): Promise<{
  deletedSnapshots: number;
  deletedLogs: number;
  deletedAlerts: number;
}> {
  try {
    const settings = await getAppSettings();
    const now = Date.now();
    const snapshotCutoff = new Date(now - settings.snapshotRetentionDays * 24 * 60 * 60 * 1000);
    const logCutoff = new Date(now - settings.logRetentionDays * 24 * 60 * 60 * 1000);

    const [snaps, logs, alerts] = await Promise.all([
      db.campaignSnapshot.deleteMany({ where: { recordedAt: { lt: snapshotCutoff } } }),
      db.systemLog.deleteMany({ where: { createdAt: { lt: logCutoff } } }),
      db.systemAlert.deleteMany({ where: { createdAt: { lt: logCutoff } } }),
    ]);

    return {
      deletedSnapshots: snaps.count,
      deletedLogs: logs.count,
      deletedAlerts: alerts.count,
    };
  } catch (error) {
    console.error("[DB Maintenance] Lỗi dọn dữ liệu cũ:", error);
    return { deletedSnapshots: 0, deletedLogs: 0, deletedAlerts: 0 };
  }
}
