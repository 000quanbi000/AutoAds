import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { checkAdAccountsHealthFromFacebook } from "@/lib/facebook-api";
import { buildHealthSnapshot } from "@/lib/health-snapshot";
import { sendHealthAlertToTelegram } from "@/lib/telegram";

export const maxDuration = 60;

function isAuthorizedCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const authHeader = request.headers.get("authorization") || "";
  if (authHeader === `Bearer ${secret}`) return true;
  const { searchParams } = new URL(request.url);
  if (searchParams.get("secret") === secret) return true;
  return false;
}

export async function GET(request: Request) {
  try {
    const authorizedByCron = isAuthorizedCron(request);
    if (!authorizedByCron) {
      const session = await auth();
      if (!session?.user || session.user.role !== "ADMIN") {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    const liveAccounts = await checkAdAccountsHealthFromFacebook();
    const snapshot = await buildHealthSnapshot();

    let telegramSent = 0;
    if (snapshot.unhealthyAccounts.length > 0 || snapshot.fatiguedCampaigns.length > 0) {
      const tg = await sendHealthAlertToTelegram({
        unhealthyAccounts: snapshot.unhealthyAccounts,
        fatiguedCampaigns: snapshot.fatiguedCampaigns,
      });
      telegramSent = tg.sent;
    }

    return NextResponse.json({
      success: true,
      checkedAccounts: liveAccounts.checked,
      unhealthyAccountsCount: snapshot.unhealthyAccounts.length,
      fatiguedCampaignsCount: snapshot.fatiguedCampaigns.length,
      telegramSent,
    });
  } catch (error) {
    console.error("[Cron Health Scan] Lỗi:", error);
    return NextResponse.json(
      { success: false, error: "Lỗi chạy lịch quét sức khỏe TKQC & mỏi bài." },
      { status: 500 }
    );
  }
}
