import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireEditor } from "@/lib/api-auth";
import { encryptToken } from "@/lib/crypto";
import { checkRateLimitAsync, getClientIp } from "@/lib/rate-limit";
import {
  verifyAndDiscoverFacebookAdAccounts,
  syncFacebookCampaignsDetailed,
  type DiscoveredFbAdAccount,
} from "@/lib/facebook-api";

export async function POST(request: Request) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const ip = getClientIp(request);
    const rl = await checkRateLimitAsync(`fb-discover:${session.user.id}:${ip}`, 15, 5 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: `Thao tác quá nhanh. Vui lòng thử lại sau ${rl.retryAfterSeconds} giây.`,
        },
        { status: 429 }
      );
    }

    const body = await request.json();
    const { action = "discover", accessToken, accounts, syncNow = true } = body;

    if (!accessToken || !String(accessToken).trim()) {
      return NextResponse.json(
        { success: false, error: "Vui lòng nhập Facebook Access Token." },
        { status: 400 }
      );
    }

    if (action === "discover") {
      const result = await verifyAndDiscoverFacebookAdAccounts(String(accessToken));
      if (!result.ok) {
        return NextResponse.json(
          { success: false, error: result.error || "Xác thực Token thất bại." },
          { status: 400 }
        );
      }
      return NextResponse.json({
        success: true,
        user: result.user,
        accounts: result.accounts,
      });
    }

    if (action === "import") {
      const selected: DiscoveredFbAdAccount[] = Array.isArray(accounts) ? accounts : [];
      if (selected.length === 0) {
        return NextResponse.json(
          { success: false, error: "Hãy chọn ít nhất 1 tài khoản quảng cáo để kết nối." },
          { status: 400 }
        );
      }

      const encrypted = encryptToken(String(accessToken));
      const imported: Array<{ id: string; name: string; fbAccountId: string; syncedCampaigns: number; syncError?: string }> = [];

      for (const acc of selected) {
        const fbId = acc.fbAccountId.startsWith("act_")
          ? acc.fbAccountId
          : `act_${acc.fbAccountId}`;

        const existing = await db.adAccount.findFirst({
          where: {
            fbAccountId: fbId,
            OR: [{ ownerId: session.user.id }, { ownerId: null }],
          },
        });

        const saved = existing
          ? await db.adAccount.update({
              where: { id: existing.id },
              data: {
                ownerId: session.user.id,
                name: acc.name,
                status: acc.status === "ACTIVE" ? "ACTIVE" : "PAUSED",
                balance: acc.balance || 0,
                currency: acc.currency || "VND",
                accessToken: encrypted,
              },
            })
          : await db.adAccount.create({
              data: {
                ownerId: session.user.id,
                fbAccountId: fbId,
                name: acc.name,
                status: acc.status === "ACTIVE" ? "ACTIVE" : "PAUSED",
                balance: acc.balance || 0,
                currency: acc.currency || "VND",
                accessToken: encrypted,
              },
            });

        let syncedCampaigns = 0;
        let syncError: string | undefined;

        if (syncNow) {
          const syncRes = await syncFacebookCampaignsDetailed(saved.id);
          syncedCampaigns = syncRes.syncedCount;
          syncError = syncRes.error;
        }

        imported.push({
          id: saved.id,
          name: saved.name,
          fbAccountId: fbId,
          syncedCampaigns,
          syncError,
        });
      }

      const totalCampaigns = imported.reduce((sum, i) => sum + i.syncedCampaigns, 0);

      await db.systemLog.create({
        data: {
          ownerId: session.user.id,
          action: "Kết nối Facebook Ads",
          target: `${imported.length} tài khoản BM`,
          status: "SUCCESS",
          message: `Đã kết nối thành công ${imported.length} tài khoản quảng cáo Facebook và đồng bộ ${totalCampaigns} chiến dịch thật.`,
        },
      });

      return NextResponse.json({
        success: true,
        importedCount: imported.length,
        totalCampaigns,
        imported,
      });
    }

    return NextResponse.json({ success: false, error: "Action không hợp lệ." }, { status: 400 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    console.error("[FB Discover/Import] Error:", error);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
