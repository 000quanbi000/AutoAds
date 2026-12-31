import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, requireEditor, getOwnerWhere, isAdminRole } from "@/lib/api-auth";
import { syncFacebookCampaignsBatch, type FbDatePreset } from "@/lib/facebook-api";

export async function GET(request: Request) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse || !session) return errorResponse!;

    const { searchParams } = new URL(request.url);
    const onlyActive = searchParams.get("onlyActive") === "true";
    const ownerIdParam = searchParams.get("ownerId");

    const ownerFilter =
      isAdminRole(session.user.role) && ownerIdParam && ownerIdParam !== "all"
        ? { ownerId: ownerIdParam }
        : getOwnerWhere(session);

    const accounts = await db.adAccount.findMany({
      where: {
        ...ownerFilter,
        fbAccountId: { not: null },
        accessToken: { not: null },
        ...(onlyActive ? { status: "ACTIVE" } : {}),
      },
      select: {
        id: true,
        name: true,
        fbAccountId: true,
        status: true,
        currency: true,
        ownerId: true,
      },
      orderBy: { name: "asc" },
    });

    return NextResponse.json({ accounts });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const body = await request.json().catch(() => ({}));
    const datePreset = (body.datePreset || "today") as FbDatePreset;
    const since = body.since ? String(body.since) : undefined;
    const until = body.until ? String(body.until) : undefined;
    const isBackground = Boolean(body.background);
    const adAccountId = body.adAccountId ? String(body.adAccountId) : undefined;
    const rawIds = Array.isArray(body.adAccountIds)
      ? body.adAccountIds
      : Array.isArray(body.accountIds)
      ? body.accountIds
      : undefined;
    const adAccountIds: string[] | undefined = rawIds ? rawIds.map(String) : undefined;

    const accounts = await db.adAccount.findMany({
      where: {
        ...getOwnerWhere(session),
        fbAccountId: { not: null },
        accessToken: { not: null },
        ...(adAccountIds && adAccountIds.length > 0
          ? { id: { in: adAccountIds } }
          : adAccountId && adAccountId !== "all"
          ? { id: adAccountId }
          : {}),
      },
      select: { id: true, name: true },
    });

    if (accounts.length === 0) {
      return NextResponse.json(
        { success: false, error: "Chưa có tài khoản quảng cáo Facebook nào để đồng bộ." },
        { status: 400 }
      );
    }

    // Gom tới 20 TKQC vào 1 Meta Graph Batch HTTP POST duy nhất (nếu là auto-sync ngầm thì bỏ qua TK vừa sync < 3 phút)
    const { syncedAccounts, totalCampaigns, errors } = await syncFacebookCampaignsBatch(
      accounts.map((a) => a.id),
      {
        datePreset,
        since,
        until,
        ...(isBackground ? { skipIfSyncedWithinMs: 3 * 60 * 1000 } : {}),
      }
    );

    return NextResponse.json({
      success: errors.length === 0 || totalCampaigns > 0 || syncedAccounts > 0,
      datePreset,
      syncedAccounts,
      totalCampaigns,
      errors,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
