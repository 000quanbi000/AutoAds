import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, requireEditor } from "@/lib/api-auth";

export async function GET(request: Request) {
  try {
    const { errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const { searchParams } = new URL(request.url);
    const adAccountId = searchParams.get("adAccountId");

    const where: Record<string, any> = {};
    if (adAccountId && adAccountId !== "all") {
      where.adAccountId = adAccountId;
    }

    const campaigns = await db.campaign.findMany({
      where,
      include: {
        adAccount: {
          select: {
            id: true,
            name: true,
            status: true,
            balance: true,
            currency: true,
            fbAccountId: true,
          },
        },
        campaignRules: {
          include: {
            rule: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(campaigns);
  } catch (error: any) {
    console.error("GET campaigns error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { errorResponse } = await requireEditor();
    if (errorResponse) return errorResponse;

    const body = await request.json();
    const { name, adAccountId, budget, ruleId } = body;

    if (!name || !adAccountId || !budget) {
      return NextResponse.json({ success: false, error: "Missing required fields" }, { status: 400 });
    }

    const campaign = await db.campaign.create({
      data: {
        name,
        adAccountId,
        budget: parseFloat(budget),
        spend: 0,
        impressions: 0,
        clicks: 0,
        conversions: 0,
        revenue: 0,
        cpa: 0,
        roas: 0,
        status: "ACTIVE",
        budgetType: "CBO",
      },
    });

    if (ruleId && ruleId !== "none") {
      await db.campaignRule.create({
        data: {
          campaignId: campaign.id,
          ruleId: ruleId,
        },
      });
    }

    const createdCampaign = await db.campaign.findUnique({
      where: { id: campaign.id },
      include: {
        adAccount: {
          select: {
            id: true,
            name: true,
            status: true,
            balance: true,
            currency: true,
            fbAccountId: true,
          },
        },
        campaignRules: {
          include: {
            rule: true,
          },
        },
      },
    });

    return NextResponse.json(createdCampaign);
  } catch (error: any) {
    console.error("POST campaign error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
