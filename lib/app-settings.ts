import { db } from "@/lib/db";

export interface AppSettingsData {
  usdToVndRate: number;
  highCpaVnd: number;
  noPurchaseSpendVnd: number;
  fatigueFreqWarning: number;
  fatigueFreqDanger: number;
  snapshotRetentionDays: number;
  logRetentionDays: number;
  savedServicePresets: string[];
}

export const DEFAULT_APP_SETTINGS: AppSettingsData = {
  usdToVndRate: Number(process.env.USD_TO_VND_RATE || 25500),
  highCpaVnd: Number(process.env.ALERT_HIGH_CPA_VND || 700000),
  noPurchaseSpendVnd: Number(process.env.ALERT_NO_PURCHASE_SPEND_VND || 800000),
  fatigueFreqWarning: 2.2,
  fatigueFreqDanger: 3.5,
  snapshotRetentionDays: 90,
  logRetentionDays: 60,
  savedServicePresets: ["Ngực", "Mũi", "Mí", "Căng da", "Hút mỡ", "Phun xăm"],
};

let cachedSettings: { data: AppSettingsData; expiresAt: number } | null = null;
const CACHE_TTL_MS = 30_000;

function parsePresets(raw: unknown): string[] {
  if (!Array.isArray(raw)) return DEFAULT_APP_SETTINGS.savedServicePresets;
  const cleaned = raw
    .map((x) => String(x || "").trim())
    .filter(Boolean)
    .slice(0, 20);
  return cleaned.length > 0 ? cleaned : DEFAULT_APP_SETTINGS.savedServicePresets;
}

/**
 * Đọc cấu hình hệ thống động từ bảng AppSettings (có cache 30s, fallback an toàn về biến môi trường).
 */
export async function getAppSettings(forceFresh = false): Promise<AppSettingsData> {
  if (!forceFresh && cachedSettings && Date.now() < cachedSettings.expiresAt) {
    return cachedSettings.data;
  }

  try {
    const row = await db.appSettings.findUnique({ where: { id: "default" } });
    if (!row) {
      cachedSettings = { data: DEFAULT_APP_SETTINGS, expiresAt: Date.now() + CACHE_TTL_MS };
      return DEFAULT_APP_SETTINGS;
    }

    const data: AppSettingsData = {
      usdToVndRate: row.usdToVndRate > 0 ? row.usdToVndRate : DEFAULT_APP_SETTINGS.usdToVndRate,
      highCpaVnd: row.highCpaVnd > 0 ? row.highCpaVnd : DEFAULT_APP_SETTINGS.highCpaVnd,
      noPurchaseSpendVnd:
        row.noPurchaseSpendVnd > 0
          ? row.noPurchaseSpendVnd
          : DEFAULT_APP_SETTINGS.noPurchaseSpendVnd,
      fatigueFreqWarning:
        row.fatigueFreqWarning > 0
          ? row.fatigueFreqWarning
          : DEFAULT_APP_SETTINGS.fatigueFreqWarning,
      fatigueFreqDanger:
        row.fatigueFreqDanger > 0
          ? row.fatigueFreqDanger
          : DEFAULT_APP_SETTINGS.fatigueFreqDanger,
      snapshotRetentionDays:
        row.snapshotRetentionDays >= 7
          ? row.snapshotRetentionDays
          : DEFAULT_APP_SETTINGS.snapshotRetentionDays,
      logRetentionDays:
        row.logRetentionDays >= 7
          ? row.logRetentionDays
          : DEFAULT_APP_SETTINGS.logRetentionDays,
      savedServicePresets: parsePresets(row.savedServicePresets),
    };

    cachedSettings = { data, expiresAt: Date.now() + CACHE_TTL_MS };
    return data;
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

export function invalidateAppSettingsCache() {
  cachedSettings = null;
}
