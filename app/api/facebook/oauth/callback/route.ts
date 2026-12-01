import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireEditor } from "@/lib/api-auth";
import { encryptToken } from "@/lib/crypto";
import {
  FB_GRAPH_VERSION,
  exchangeForLongLivedToken,
  verifyAndDiscoverFacebookAdAccounts,
  syncFacebookCampaignsDetailed,
} from "@/lib/facebook-api";

export async function GET(request: NextRequest) {
  const origin = new URL(request.url).origin;

  const { session, errorResponse } = await requireEditor();
  if (errorResponse || !session) {
    return NextResponse.redirect(new URL("/login", origin));
  }

  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const fbError = searchParams.get("error_description") || searchParams.get("error");

  if (fbError) {
    return NextResponse.redirect(
      new URL(`/settings?fb_error=${encodeURIComponent(fbError)}`, origin)
    );
  }

  const savedState = request.cookies.get("fb_oauth_state")?.value;
  if (!code || !state || !savedState || state !== savedState) {
    return NextResponse.redirect(new URL("/settings?fb_error=invalid_state", origin));
  }

  const appId = process.env.FACEBOOK_APP_ID;
  const appSecret = process.env.FACEBOOK_APP_SECRET;
  if (!appId || !appSecret) {
    return NextResponse.redirect(new URL("/settings?fb_error=missing_app_config", origin));
  }

  try {
    const redirectUri = `${origin}/api/facebook/oauth/callback`;
    const tokenUrl =
      `https://graph.facebook.com/${FB_GRAPH_VERSION}/oauth/access_token` +
      `?client_id=${encodeURIComponent(appId)}` +
      `&redirect_uri=${encodeURIComponent(redirectUri)}` +
      `&client_secret=${encodeURIComponent(appSecret)}` +
      `&code=${encodeURIComponent(code)}`;

    const tokenRes = await fetch(tokenUrl);
    const tokenData = await tokenRes.json();

    if (!tokenRes.ok || !tokenData.access_token) {
      const errMsg = tokenData?.error?.message || "Không lấy được Access Token từ Facebook.";
      return NextResponse.redirect(
        new URL(`/settings?fb_error=${encodeURIComponent(errMsg)}`, origin)
      );
    }

    // Đổi sang Long-lived Token (~60 ngày)
    const { accessToken: longLivedToken } = await exchangeForLongLivedToken(tokenData.access_token);

    // Quét danh sách Ad Accounts
    const discovered = await verifyAndDiscoverFacebookAdAccounts(longLivedToken);
    if (!discovered.ok) {
      return NextResponse.redirect(
        new URL(`/settings?fb_error=${encodeURIComponent(discovered.error || "discovery_failed")}`, origin)
      );
    }

    const encrypted = encryptToken(longLivedToken);
    let totalCampaigns = 0;

    for (const acc of discovered.accounts) {
      const existing = await db.adAccount.findFirst({
        where: { fbAccountId: acc.fbAccountId, ownerId: session.user.id },
      });

      const saved = existing
        ? await db.adAccount.update({
            where: { id: existing.id },
            data: {
              name: acc.name,
              status: acc.status,
              balance: acc.balance,
              currency: acc.currency,
              accessToken: encrypted,
            },
          })
        : await db.adAccount.create({
            data: {
              ownerId: session.user.id,
              fbAccountId: acc.fbAccountId,
              name: acc.name,
              status: acc.status,
              balance: acc.balance,
              currency: acc.currency,
              accessToken: encrypted,
            },
          });

      if (saved.status === "ACTIVE") {
        const syncRes = await syncFacebookCampaignsDetailed(saved.id);
        totalCampaigns += syncRes.syncedCount;
      }
    }

    await db.systemLog.create({
      data: {
        ownerId: session.user.id,
        action: "Kết nối Facebook OAuth",
        target: discovered.user?.name || "Facebook User",
        status: "SUCCESS",
        message: `Kết nối OAuth thành công ${discovered.accounts.length} tài khoản BM và đồng bộ ${totalCampaigns} chiến dịch.`,
      },
    });

    const response = NextResponse.redirect(
      new URL(
        `/settings?fb_connected=${discovered.accounts.length}&fb_campaigns=${totalCampaigns}`,
        origin
      )
    );
    response.cookies.delete("fb_oauth_state");
    return response;
  } catch (error) {
    const msg = error instanceof Error ? error.message : "oauth_failed";
    return NextResponse.redirect(
      new URL(`/settings?fb_error=${encodeURIComponent(msg)}`, origin)
    );
  }
}
