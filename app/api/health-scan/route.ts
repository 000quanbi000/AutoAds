import { NextResponse } from "next/server";
import { requireAuth, requireEditor, isAdminRole } from "@/lib/api-auth";
import { checkAdAccountsHealthFromFacebook } from "@/lib/facebook-api";
import { sendHealthAlertToTelegram } from "@/lib/telegram";
import { buildHealthSnapshot } from "@/lib/health-snapshot";

export const maxDuration = 60;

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
