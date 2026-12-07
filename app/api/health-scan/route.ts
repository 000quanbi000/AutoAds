import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, requireEditor, isAdminRole } from "@/lib/api-auth";
import {
  checkAdAccountsHealthFromFacebook,
  getFbAccountStatusLabel,
  extractRawFbCampaignId,
} from "@/lib/facebook-api";
import { sendHealthAlertToTelegram } from "@/lib/telegram";

export const maxDuration = 60;

async function buildHealthSnapshot(ownerId?: string) {
  const [accounts, campaigns] = await Promise.all([
    db.adAccount.findMany({
      where: ownerId ? { ownerId } : {},
      select: {
        id: true,
        fbAccountId: true,
        name: true,
        fbAccountStatus: true,
        balance: true,
        currency: true,
      },
    }),
    db.campaign.findMany({
      where: {
        ...(ownerId ? { adAccount: { ownerId } } : {}),
        spend: { gt: 50000 },
        frequency: { gte: 2.2 },
      },
      include: {
        adAccount: { select: { name: true, fbAccountId: true, currency: true } },
      },
      orderBy: { frequency: "desc" },
    }),
  ]);

  // Khử trùng lặp TKQC theo fbAccountId
  const unhealthyMap = new Map<
    string,
    {
      id: string;
      fbAccountId: string;
      name: string;
      fbAccountStatus: number;
      statusLabel: string;
      severity: "ok" | "warning" | "danger";
      balance: number;
      currency: string;
    }
  >();

  for (const acc of accounts) {
    if ((acc.fbAccountStatus || 1) !== 1) {
      const key = (acc.fbAccountId || acc.id).replace(/^act_/, "");
      const meta = getFbAccountStatusLabel(acc.fbAccountStatus || 1);
      unhealthyMap.set(key, {
        id: acc.id,
        fbAccountId: acc.fbAccountId || acc.id,
        name: acc.name,
        fbAccountStatus: acc.fbAccountStatus,
        statusLabel: meta.label,
        severity: meta.severity,
        balance: acc.balance,
        currency: acc.currency,
      });
    }
  }

  // Khử trùng lặp chiến dịch mỏi bài theo raw FB Campaign ID
  const fatiguedMap = new Map<
    string,
    {
      id: string;
      name: string;
      adAccountName: string;
      frequency: number;
      ctr: number;
      cpm: number;
      spend: number;
      conversions: number;
      severity: "warning" | "danger";
      reason: string;
    }
  >();

  for (const c of campaigns) {
    const rawId = extractRawFbCampaignId(c.id);
    if (fatiguedMap.has(rawId)) continue;
    const isSevere = c.frequency >= 3.5 || (c.frequency >= 2.8 && c.ctr > 0 && c.ctr < 1.0);
    fatiguedMap.set(rawId, {
      id: c.id,
      name: c.name,
      adAccountName: c.adAccount.name,
      frequency: c.frequency,
      ctr: c.ctr,
      cpm: c.cpm,
      spend: c.spend,
      conversions: c.conversions,
      severity: isSevere ? "danger" : "warning",
      reason:
        c.frequency >= 3.5
          ? `Tần suất rất cao (${c.frequency.toFixed(2)}) — nên thay bài/content mới`
          : c.ctr > 0 && c.ctr < 1.0
          ? `Tần suất ${c.frequency.toFixed(2)} & CTR thấp (${c.ctr.toFixed(2)}%) — dấu hiệu mỏi bài`
          : `Tần suất đang tăng (${c.frequency.toFixed(2)}) — theo dõi thay bài`,
    });
  }

  return {
    totalAccounts: accounts.length,
    unhealthyAccounts: Array.from(unhealthyMap.values()),
    fatiguedCampaigns: Array.from(fatiguedMap.values()),
  };
}

export async function GET() {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse || !session) return errorResponse!;

    const ownerFilter = isAdminRole(session.user.role) ? undefined : session.user.id;
    const snapshot = await buildHealthSnapshot(ownerFilter);
    return NextResponse.json(snapshot);
  } catch (error) {
    console.error("[Health Scan GET] Lỗi:", error);
    return NextResponse.json({ error: "Không thể tải dữ liệu sức khỏe tài khoản." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const body = await request.json().catch(() => ({}));
    const sendTelegram = Boolean(body.sendTelegram);
    const ownerFilter = isAdminRole(session.user.role) ? undefined : session.user.id;

    // 1. Quét trực tiếp trạng thái sức khỏe TKQC từ Facebook (batch 50 TK/request)
    const liveAccounts = await checkAdAccountsHealthFromFacebook(ownerFilter);
    const snapshot = await buildHealthSnapshot(ownerFilter);

    let telegramSent = 0;
    if (
      sendTelegram &&
      (snapshot.unhealthyAccounts.length > 0 || snapshot.fatiguedCampaigns.length > 0)
    ) {
      const tg = await sendHealthAlertToTelegram({
        unhealthyAccounts: snapshot.unhealthyAccounts,
        fatiguedCampaigns: snapshot.fatiguedCampaigns,
        ownerId: ownerFilter,
      });
      telegramSent = tg.sent;
    }

    return NextResponse.json({
      ok: true,
      checkedAccounts: liveAccounts.checked,
      telegramSent,
      ...snapshot,
    });
  } catch (error) {
    console.error("[Health Scan POST] Lỗi:", error);
    return NextResponse.json({ ok: false, error: "Lỗi quét sức khỏe tài khoản Facebook." }, { status: 500 });
  }
}
