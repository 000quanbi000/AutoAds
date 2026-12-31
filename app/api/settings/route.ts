import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, requireAdmin } from "@/lib/api-auth";
import { getAppSettings, invalidateAppSettingsCache } from "@/lib/app-settings";
import { createAuditLog } from "@/lib/audit";

export async function GET() {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse || !session) return errorResponse!;

    const settings = await getAppSettings(true);
    return NextResponse.json({ success: true, settings });
  } catch (error) {
    console.error("[Settings GET] Lỗi:", error);
    return NextResponse.json(
      { success: false, error: "Không thể tải cấu hình hệ thống." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const { session, errorResponse } = await requireAdmin();
    if (errorResponse || !session) return errorResponse!;

    const body = await request.json().catch(() => ({}));

    const usdToVndRate = Math.max(1000, Math.min(100000, Math.round(Number(body.usdToVndRate) || 25500)));
    const highCpaVnd = Math.max(10000, Math.min(50000000, Math.round(Number(body.highCpaVnd) || 700000)));
    const noPurchaseSpendVnd = Math.max(
      10000,
      Math.min(50000000, Math.round(Number(body.noPurchaseSpendVnd) || 800000))
    );
    const fatigueFreqWarning = Math.max(1.1, Math.min(10, Number(body.fatigueFreqWarning) || 2.2));
    const fatigueFreqDanger = Math.max(
      fatigueFreqWarning + 0.3,
      Math.min(20, Number(body.fatigueFreqDanger) || 3.5)
    );
    const snapshotRetentionDays = Math.max(7, Math.min(365, Math.round(Number(body.snapshotRetentionDays) || 90)));
    const logRetentionDays = Math.max(7, Math.min(365, Math.round(Number(body.logRetentionDays) || 60)));

    const rawPresets = Array.isArray(body.savedServicePresets)
      ? body.savedServicePresets
      : typeof body.savedServicePresets === "string"
      ? body.savedServicePresets.split(",")
      : [];
    const savedServicePresets: string[] = Array.from(
      new Set(
        rawPresets
          .map((s: unknown) => String(s || "").trim())
          .filter((s: string): s is string => s.length > 0)
          .slice(0, 20)
      )
    );

    const saved = await db.appSettings.upsert({
      where: { id: "default" },
      update: {
        usdToVndRate,
        highCpaVnd,
        noPurchaseSpendVnd,
        fatigueFreqWarning,
        fatigueFreqDanger,
        snapshotRetentionDays,
        logRetentionDays,
        savedServicePresets: savedServicePresets.length > 0 ? savedServicePresets : undefined,
        updatedBy: session.user.email || session.user.id,
      },
      create: {
        id: "default",
        usdToVndRate,
        highCpaVnd,
        noPurchaseSpendVnd,
        fatigueFreqWarning,
        fatigueFreqDanger,
        snapshotRetentionDays,
        logRetentionDays,
        savedServicePresets:
          savedServicePresets.length > 0
            ? savedServicePresets
            : ["Ngực", "Mũi", "Mí", "Căng da", "Hút mỡ", "Phun xăm"],
        updatedBy: session.user.email || session.user.id,
      },
    });

    invalidateAppSettingsCache();

    await createAuditLog({
      userId: session.user.id,
      action: "UPDATE",
      resource: "AppSettings",
      resourceId: "default",
      metadata: {
        usdToVndRate,
        highCpaVnd,
        noPurchaseSpendVnd,
        fatigueFreqWarning,
        fatigueFreqDanger,
        snapshotRetentionDays,
        logRetentionDays,
      },
    });

    return NextResponse.json({
      success: true,
      settings: {
        usdToVndRate: saved.usdToVndRate,
        highCpaVnd: saved.highCpaVnd,
        noPurchaseSpendVnd: saved.noPurchaseSpendVnd,
        fatigueFreqWarning: saved.fatigueFreqWarning,
        fatigueFreqDanger: saved.fatigueFreqDanger,
        snapshotRetentionDays: saved.snapshotRetentionDays,
        logRetentionDays: saved.logRetentionDays,
        savedServicePresets: Array.isArray(saved.savedServicePresets)
          ? saved.savedServicePresets
          : [],
      },
    });
  } catch (error) {
    console.error("[Settings POST] Lỗi:", error);
    return NextResponse.json(
      { success: false, error: "Không thể lưu cấu hình hệ thống." },
      { status: 500 }
    );
  }
}
