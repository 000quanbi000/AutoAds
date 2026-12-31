import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireEditor } from "@/lib/api-auth";
import { encryptToken } from "@/lib/crypto";
import {
  FB_GRAPH_VERSION,
  exchangeForLongLivedToken,
  verifyAndDiscoverFacebookAdAccounts,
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

    // Đổi sang Long-lived Token (~60 ngày) và tính ngày hết hạn để cảnh báo sớm qua Telegram
    const { accessToken: longLivedToken, expiresIn } = await exchangeForLongLivedToken(
      tokenData.access_token
    );
    const effectiveExpiresInSec =
      typeof expiresIn === "number" && expiresIn > 0
        ? expiresIn
        : typeof tokenData.expires_in === "number" && tokenData.expires_in > 0
        ? tokenData.expires_in
        : 60 * 24 * 60 * 60; // mặc định ~60 ngày cho Meta Long-lived Token
    const tokenExpiresAt = new Date(Date.now() + effectiveExpiresInSec * 1000);

    // Quét toàn bộ danh sách Ad Accounts (hỗ trợ phân trang > 50/100 TK)
    const discovered = await verifyAndDiscoverFacebookAdAccounts(longLivedToken);
    if (!discovered.ok) {
      return NextResponse.redirect(
        new URL(`/settings?fb_error=${encodeURIComponent(discovered.error || "discovery_failed")}`, origin)
      );
    }

    const encrypted = encryptToken(longLivedToken);

    // Lưu nhanh danh sách tài khoản BM vào DB theo lô song song (nhận lại cả bản ghi cũ chưa gán ownerId nếu có)
    const existingAccounts = await db.adAccount.findMany({
      where: {
        fbAccountId: { not: null },
        OR: [{ ownerId: session.user.id }, { ownerId: null }],
      },
      select: { id: true, fbAccountId: true, ownerId: true },
    });
    const existingByFbId = new Map<string | null, string>();
    for (const a of existingAccounts) {
      if (!existingByFbId.has(a.fbAccountId) || a.ownerId === session.user.id) {
        existingByFbId.set(a.fbAccountId, a.id);
      }
    }

    const BATCH_SIZE = 15;
    for (let i = 0; i < discovered.accounts.length; i += BATCH_SIZE) {
      const chunk = discovered.accounts.slice(i, i + BATCH_SIZE);
      await Promise.all(
        chunk.map((acc) => {
          const existingId = existingByFbId.get(acc.fbAccountId);
          if (existingId) {
            return db.adAccount.update({
              where: { id: existingId },
              data: {
                ownerId: session.user.id,
                name: acc.name,
                status: acc.status,
                balance: acc.balance,
                currency: acc.currency,
                accessToken: encrypted,
                tokenExpiresAt,
                lastSyncError: null,
              },
            });
          }
          return db.adAccount.create({
            data: {
              ownerId: session.user.id,
              fbAccountId: acc.fbAccountId,
              name: acc.name,
              status: acc.status,
              balance: acc.balance,
              currency: acc.currency,
              accessToken: encrypted,
              tokenExpiresAt,
              lastSyncError: null,
            },
          });
        })
      );
    }

    await db.systemLog.create({
      data: {
        ownerId: session.user.id,
        action: "Kết nối Facebook OAuth",
        target: discovered.user?.name || "Facebook User",
        status: "SUCCESS",
        message: `Kết nối OAuth thành công ${discovered.accounts.length} tài khoản BM (Token 60 ngày).`,
      },
    });

    const response = NextResponse.redirect(
      new URL(`/settings?fb_connected=${discovered.accounts.length}&need_sync=1`, origin)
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
