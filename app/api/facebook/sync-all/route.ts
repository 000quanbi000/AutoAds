import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireEditor, getOwnerWhere } from "@/lib/api-auth";
import { syncFacebookCampaignsDetailed, type FbDatePreset } from "@/lib/facebook-api";

export async function POST(request: Request) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const body = await request.json().catch(() => ({}));
    const datePreset = (body.datePreset || "today") as FbDatePreset;
    const adAccountId = body.adAccountId ? String(body.adAccountId) : undefined;

    const accounts = await db.adAccount.findMany({
      where: {
        ...getOwnerWhere(session),
        fbAccountId: { not: null },
        accessToken: { not: null },
        ...(adAccountId && adAccountId !== "all" ? { id: adAccountId } : {}),
      },
    });

    if (accounts.length === 0) {
      return NextResponse.json(
        { success: false, error: "Chưa có tài khoản quảng cáo Facebook nào được kết nối." },
        { status: 400 }
      );
    }

    let totalCampaigns = 0;
    const errors: string[] = [];

    for (const acc of accounts) {
      const res = await syncFacebookCampaignsDetailed(acc.id, datePreset);
      if (res.ok) {
        totalCampaigns += res.syncedCount;
      } else if (res.error) {
        errors.push(`${acc.name}: ${res.error}`);
      }
    }

    return NextResponse.json({
      success: errors.length === 0 || totalCampaigns > 0,
      datePreset,
      syncedAccounts: accounts.length,
      totalCampaigns,
      errors,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
