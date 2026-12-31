import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { verifyCronSecret } from "@/lib/api-auth";
import { checkAdAccountsHealthFromFacebook } from "@/lib/facebook-api";
import { buildHealthSnapshot } from "@/lib/health-snapshot";
import {
  sendHealthAlertToTelegram,
  sendTokenExpiryAlertToTelegram,
} from "@/lib/telegram";
import { pruneOldDatabaseRecords } from "@/lib/db-maintenance";

export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const authorizedByCron = verifyCronSecret(request);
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
      telegramSent += tg.sent;
    }

    // Kiểm tra các TKQC có Meta Access Token sắp hết hạn (<= 7 ngày) hoặc đã hết hạn
    const sevenDaysLater = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const expiringRaw = await db.adAccount.findMany({
      where: {
        fbAccountId: { not: null },
        accessToken: { not: null },
        tokenExpiresAt: { lte: sevenDaysLater },
      },
      select: {
        name: true,
        fbAccountId: true,
        tokenExpiresAt: true,
      },
      orderBy: { tokenExpiresAt: "asc" },
    });

    // Khử trùng lặp theo fbAccountId (giữ bản ghi có tokenExpiresAt sớm nhất do đã orderBy asc)
    const seenFbIds = new Set<string>();
    const expiringAccounts: Array<{
      name: string;
      fbAccountId: string;
      daysLeft: number;
      expiresAtText: string;
    }> = [];
    for (const acc of expiringRaw) {
      const fbKey = (acc.fbAccountId || "").replace(/^act_/, "");
      if (fbKey && seenFbIds.has(fbKey)) continue;
      if (fbKey) seenFbIds.add(fbKey);
      const exp = acc.tokenExpiresAt!;
      const daysLeft = Math.ceil((exp.getTime() - Date.now()) / (24 * 60 * 60 * 1000));
      expiringAccounts.push({
        name: acc.name,
        fbAccountId: acc.fbAccountId || "",
        daysLeft,
        expiresAtText: exp.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }),
      });
    }

    if (expiringAccounts.length > 0) {
      const tgExp = await sendTokenExpiryAlertToTelegram({ expiringAccounts });
      telegramSent += tgExp.sent;
    }

    // Dọn dẹp định kỳ bản ghi cũ (> retentionDays) để tránh phình dung lượng NeonDB
    const pruned = await pruneOldDatabaseRecords();

    return NextResponse.json({
      success: true,
      checkedAccounts: liveAccounts.checked,
      unhealthyAccountsCount: snapshot.unhealthyAccounts.length,
      fatiguedCampaignsCount: snapshot.fatiguedCampaigns.length,
      expiringTokensCount: expiringAccounts.length,
      telegramSent,
      pruned,
    });
  } catch (error) {
    console.error("[Cron Health Scan] Lỗi:", error);
    return NextResponse.json(
      { success: false, error: "Lỗi chạy lịch quét sức khỏe TKQC & mỏi bài." },
      { status: 500 }
    );
  }
}
