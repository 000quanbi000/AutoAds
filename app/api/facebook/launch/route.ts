import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireEditor, isAdminRole } from "@/lib/api-auth";
import { checkRateLimitAsync, getClientIp } from "@/lib/rate-limit";
import {
  cloneFacebookCampaignPaused,
  createFacebookDraftCampaign,
  type FbCampaignObjective,
} from "@/lib/facebook-api";

export const maxDuration = 60;

const ALLOWED_OBJECTIVES = new Set<FbCampaignObjective>([
  "OUTCOME_ENGAGEMENT",
  "OUTCOME_SALES",
  "OUTCOME_LEADS",
  "OUTCOME_TRAFFIC",
]);

export async function POST(request: Request) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const ip = getClientIp(request);
    const rl = await checkRateLimitAsync(`launch:${session.user.id}:${ip}`, 20, 5 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Thao tác quá nhanh. Vui lòng thử lại sau ${rl.retryAfterSeconds} giây.` },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const mode: "clone" | "create" = body.mode === "create" ? "create" : "clone";
    const adAccountId = String(body.adAccountId || "").trim();
    const baseName = String(body.name || "").trim();
    const copiesCount = Math.min(5, Math.max(1, parseInt(String(body.copiesCount || "1"), 10) || 1));
    const dailyBudget = Number(body.dailyBudget || 0) || 0;

    if (!adAccountId) {
      return NextResponse.json(
        { error: "Vui lòng chọn Tài khoản quảng cáo (TKQC / BM)." },
        { status: 400 }
      );
    }
    if (!baseName) {
      return NextResponse.json(
        { error: "Vui lòng nhập Tên chiến dịch (theo cú pháp công ty)." },
        { status: 400 }
      );
    }

    const adAccount = await db.adAccount.findUnique({
      where: { id: adAccountId },
      select: {
        id: true,
        ownerId: true,
        fbAccountId: true,
        name: true,
        currency: true,
        accessToken: true,
      },
    });

    if (!adAccount) {
      return NextResponse.json({ error: "Không tìm thấy tài khoản quảng cáo." }, { status: 404 });
    }

    if (!isAdminRole(session.user.role) && adAccount.ownerId !== session.user.id) {
      return NextResponse.json(
        { error: "Bạn không có quyền lên chiến dịch trên tài khoản quảng cáo này." },
        { status: 403 }
      );
    }

    if (!adAccount.fbAccountId || !adAccount.accessToken) {
      return NextResponse.json(
        { error: "Tài khoản quảng cáo chưa kết nối Facebook Token hợp lệ." },
        { status: 400 }
      );
    }

    const numericActId = adAccount.fbAccountId.replace(/^act_/, "");
    const adsManagerUrl = `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${encodeURIComponent(
      numericActId
    )}`;

    const created: Array<{
      id: string;
      fbCampaignId: string;
      name: string;
      status: "PAUSED";
      adsManagerUrl: string;
    }> = [];
    const errors: string[] = [];

    if (mode === "clone") {
      const sourceCampaignId = String(body.sourceCampaignId || "").trim();
      const deepCopy = body.deepCopy !== false;

      if (!sourceCampaignId) {
        return NextResponse.json(
          { error: "Vui lòng chọn chiến dịch mẫu (chiến dịch thắng) để nhân bản." },
          { status: 400 }
        );
      }

      for (let i = 1; i <= copiesCount; i++) {
        const finalName = copiesCount > 1 ? `${baseName} #${i}` : baseName;
        const res = await cloneFacebookCampaignPaused({
          sourceCampaignId,
          encryptedAccessToken: adAccount.accessToken,
          newName: finalName,
          deepCopy,
          newDailyBudget: dailyBudget > 0 ? dailyBudget : undefined,
          currency: adAccount.currency,
        });

        if (res.ok && res.newCampaignId) {
          const scopedId = `${adAccount.id}_${res.newCampaignId}`;
          await db.campaign
            .upsert({
              where: { id: scopedId },
              create: {
                id: scopedId,
                adAccountId: adAccount.id,
                name: finalName,
                status: "PAUSED",
                budgetType: dailyBudget > 0 ? "CBO" : "ABO",
                budget: dailyBudget > 0 ? dailyBudget : 0,
              },
              update: {
                name: finalName,
                status: "PAUSED",
              },
            })
            .catch(() => {});

          created.push({
            id: scopedId,
            fbCampaignId: res.newCampaignId,
            name: finalName,
            status: "PAUSED",
            adsManagerUrl,
          });
        } else {
          errors.push(res.error || `Nhân bản #${i} thất bại.`);
        }
      }
    } else {
      const objective: FbCampaignObjective = ALLOWED_OBJECTIVES.has(body.objective)
        ? body.objective
        : "OUTCOME_ENGAGEMENT";
      const budgetType: "CBO" | "ABO" = body.budgetType === "ABO" ? "ABO" : "CBO";

      for (let i = 1; i <= copiesCount; i++) {
        const finalName = copiesCount > 1 ? `${baseName} #${i}` : baseName;
        const res = await createFacebookDraftCampaign({
          fbAccountId: adAccount.fbAccountId,
          encryptedAccessToken: adAccount.accessToken,
          name: finalName,
          objective,
          budgetType,
          dailyBudget: budgetType === "CBO" ? dailyBudget : undefined,
          currency: adAccount.currency,
        });

        if (res.ok && res.newCampaignId) {
          const scopedId = `${adAccount.id}_${res.newCampaignId}`;
          await db.campaign
            .upsert({
              where: { id: scopedId },
              create: {
                id: scopedId,
                adAccountId: adAccount.id,
                name: finalName,
                status: "PAUSED",
                budgetType,
                budget: budgetType === "CBO" ? dailyBudget : 0,
              },
              update: {
                name: finalName,
                status: "PAUSED",
              },
            })
            .catch(() => {});

          created.push({
            id: scopedId,
            fbCampaignId: res.newCampaignId,
            name: finalName,
            status: "PAUSED",
            adsManagerUrl,
          });
        } else {
          errors.push(res.error || `Tạo chiến dịch #${i} thất bại.`);
        }
      }
    }

    await db.systemLog.create({
      data: {
        ownerId: session.user.id,
        action: mode === "clone" ? "Nhân bản chiến dịch (PAUSED)" : "Tạo chiến dịch mới (PAUSED)",
        target: adAccount.name,
        status: created.length > 0 ? "SUCCESS" : "FAILED",
        message:
          created.length > 0
            ? `Đã tạo thành công ${created.length}/${copiesCount} chiến dịch ở trạng thái PAUSED trên "${adAccount.name}": ${created
                .map((c) => c.name)
                .join(", ")}.`
            : `Thất bại trên "${adAccount.name}": ${errors[0] || "Không rõ nguyên nhân"}`,
      },
    });

    if (created.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: errors[0] || "Không thể tạo chiến dịch trên Facebook.",
          errors,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      mode,
      adAccountName: adAccount.name,
      adsManagerUrl,
      createdCount: created.length,
      created,
      errors,
    });
  } catch (error) {
    console.error("[FB Launch] Lỗi:", error);
    return NextResponse.json(
      { ok: false, error: "Lỗi máy chủ khi lên chiến dịch Facebook." },
      { status: 500 }
    );
  }
}
