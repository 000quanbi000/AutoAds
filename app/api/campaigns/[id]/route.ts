import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { type CampaignStatus } from "@prisma/client";
import { requireEditor, isAdminRole } from "@/lib/api-auth";
import { redactSecrets } from "@/lib/crypto";
import {
  ADS_MUTATIONS_DISABLED,
  updateFacebookCampaignStatus,
  updateFacebookCampaignBudget,
} from "@/lib/facebook-api";

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const { id } = await params;

    // Kiểm tra quyền sở hữu (chống IDOR)
    const targetCampaign = await db.campaign.findUnique({
      where: { id },
      include: { adAccount: true },
    });
    if (!targetCampaign) {
      return NextResponse.json({ success: false, error: "Không tìm thấy chiến dịch." }, { status: 404 });
    }
    if (!isAdminRole(session.user.role) && targetCampaign.adAccount?.ownerId !== session.user.id) {
      return NextResponse.json(
        { success: false, error: "Bạn không có quyền chỉnh sửa chiến dịch của nhân sự khác." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { status, budget, ruleIds } = body;

    if (ADS_MUTATIONS_DISABLED && (status !== undefined || budget !== undefined)) {
      return NextResponse.json(
        {
          success: false,
          error: "Chức năng bật/tắt chiến dịch và điều chỉnh ngân sách đang tạm khóa (Chế độ chỉ đọc).",
        },
        { status: 403 }
      );
    }

    const updateData: Record<string, any> = {};
    if (status !== undefined) updateData.status = status as CampaignStatus;
    if (budget !== undefined) updateData.budget = parseFloat(budget);

    // Đồng bộ 2 chiều lên Facebook Graph API nếu đang ở chế độ LIVE và tài khoản BM có Token
    if (process.env.FACEBOOK_MODE === "live" && (status !== undefined || budget !== undefined)) {
      const existing = await db.campaign.findUnique({
        where: { id },
        include: { adAccount: true },
      });

      if (existing?.adAccount?.accessToken && existing.adAccount.fbAccountId) {
        const token = existing.adAccount.accessToken;
        const currency = existing.adAccount.currency || "VND";

        if (status === "ACTIVE" || status === "PAUSED") {
          await updateFacebookCampaignStatus(id, status, token);
        }
        if (budget !== undefined && !Number.isNaN(parseFloat(budget))) {
          await updateFacebookCampaignBudget(id, parseFloat(budget), token, currency);
        }
      }
    }

    // Perform database transaction
    const updated = await db.$transaction(async (tx) => {
      const camp = await tx.campaign.update({
        where: { id },
        data: updateData,
      });

      if (ruleIds !== undefined) {
        // Delete existing relations
        await tx.campaignRule.deleteMany({
          where: { campaignId: id },
        });

        // Add new relations
        if (Array.isArray(ruleIds) && ruleIds.length > 0) {
          await tx.campaignRule.createMany({
            data: ruleIds.map((rId: string) => ({
              campaignId: id,
              ruleId: rId,
            })),
          });
        }
      }

      return tx.campaign.findUnique({
        where: { id },
        include: {
          campaignRules: {
            include: {
              rule: true,
            },
          },
        },
      });
    });

    return NextResponse.json(updated);
  } catch (error: unknown) {
    console.error("PUT campaign error:", redactSecrets(error));
    return NextResponse.json(
      { success: false, error: "Không thể cập nhật chiến dịch." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const { id } = await params;
    const targetCampaign = await db.campaign.findUnique({
      where: { id },
      select: { id: true, adAccount: { select: { ownerId: true } } },
    });
    if (!targetCampaign) {
      return NextResponse.json({ success: false, error: "Không tìm thấy chiến dịch." }, { status: 404 });
    }
    if (!isAdminRole(session.user.role) && targetCampaign.adAccount?.ownerId !== session.user.id) {
      return NextResponse.json(
        { success: false, error: "Bạn không có quyền xóa chiến dịch của nhân sự khác." },
        { status: 403 }
      );
    }

    await db.campaign.delete({
      where: { id },
    });
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error("DELETE campaign error:", redactSecrets(error));
    return NextResponse.json({ success: false, error: "Không thể xóa chiến dịch." }, { status: 500 });
  }
}
