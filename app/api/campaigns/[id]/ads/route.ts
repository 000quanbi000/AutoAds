import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isAdminRole } from "@/lib/api-auth";
import { extractRawFbCampaignId, fetchCampaignAdsFatigue } from "@/lib/facebook-api";
import { getAppSettings } from "@/lib/app-settings";
import { redactSecrets } from "@/lib/crypto";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse || !session) return errorResponse!;

    const { id } = await params;
    const campaign = await db.campaign.findUnique({
      where: { id },
      include: {
        adAccount: {
          select: {
            id: true,
            name: true,
            ownerId: true,
            currency: true,
            accessToken: true,
          },
        },
      },
    });

    if (!campaign) {
      return NextResponse.json({ success: false, error: "Không tìm thấy chiến dịch." }, { status: 404 });
    }

    if (!isAdminRole(session.user.role) && campaign.adAccount?.ownerId !== session.user.id) {
      return NextResponse.json(
        { success: false, error: "Bạn không có quyền xem bài quảng cáo của nhân sự khác." },
        { status: 403 }
      );
    }

    if (!campaign.adAccount?.accessToken) {
      return NextResponse.json(
        { success: false, error: "Tài khoản quảng cáo chưa có Access Token." },
        { status: 400 }
      );
    }

    const appSettings = await getAppSettings();
    const rawFbCampaignId = extractRawFbCampaignId(campaign.id);
    const result = await fetchCampaignAdsFatigue({
      rawFbCampaignId,
      encryptedAccessToken: campaign.adAccount.accessToken,
      currency: campaign.adAccount.currency,
      usdToVndRate: appSettings.usdToVndRate,
      fatigueFreqWarning: appSettings.fatigueFreqWarning,
      fatigueFreqDanger: appSettings.fatigueFreqDanger,
    });

    if (!result.ok) {
      return NextResponse.json(
        { success: false, error: result.error || "Không thể tải danh sách bài quảng cáo." },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      campaignId: campaign.id,
      campaignName: campaign.name,
      adAccountName: campaign.adAccount.name,
      ads: result.ads,
    });
  } catch (error) {
    console.error("[Campaign Ads GET] Lỗi:", redactSecrets(error));
    return NextResponse.json(
      { success: false, error: "Không thể tải chi tiết bài quảng cáo." },
      { status: 500 }
    );
  }
}
