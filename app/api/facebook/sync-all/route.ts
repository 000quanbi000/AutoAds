import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, requireEditor, getOwnerWhere, isAdminRole } from "@/lib/api-auth";
import { syncFacebookCampaignsDetailed, type FbDatePreset } from "@/lib/facebook-api";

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
    const adAccountId = body.adAccountId ? String(body.adAccountId) : undefined;
    const adAccountIds: string[] | undefined = Array.isArray(body.adAccountIds)
      ? body.adAccountIds.map(String)
      : undefined;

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

    // Chạy song song toàn bộ tài khoản trong lô (tối đa ~5-6 TK/request từ client -> chỉ mất ~1.5 giây/lô!)
    const results = await Promise.all(
      accounts.map(async (acc) => {
        const res = await syncFacebookCampaignsDetailed(acc.id, {
          datePreset,
          since,
          until,
        });
        return { acc, res };
      })
    );

    let totalCampaigns = 0;
    const errors: string[] = [];

    for (const { acc, res } of results) {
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
