import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { requireEditor } from "@/lib/api-auth";
import { FB_GRAPH_VERSION } from "@/lib/facebook-api";

export async function GET(request: Request) {
  const { errorResponse } = await requireEditor();
  if (errorResponse) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const appId = process.env.FACEBOOK_APP_ID;
  const appSecret = process.env.FACEBOOK_APP_SECRET;
  const origin = new URL(request.url).origin;

  if (!appId || !appSecret) {
    return NextResponse.redirect(new URL("/settings?fb_error=missing_app_config", origin));
  }

  const redirectUri = `${origin}/api/facebook/oauth/callback`;
  const state = randomBytes(16).toString("hex");
  const scopes = "ads_read,ads_management,business_management";

  const oauthUrl =
    `https://www.facebook.com/${FB_GRAPH_VERSION}/dialog/oauth` +
    `?client_id=${encodeURIComponent(appId)}` +
    `&redirect_uri=${encodeURIComponent(redirectUri)}` +
    `&state=${encodeURIComponent(state)}` +
    `&scope=${encodeURIComponent(scopes)}`;

  const response = NextResponse.redirect(oauthUrl);
  response.cookies.set("fb_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });

  return response;
}
