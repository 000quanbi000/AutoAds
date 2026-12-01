import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { type MetricType, type RuleOperator, type RuleAction } from "@prisma/client";
import { requireAuth, requireEditor, getOwnerWhere } from "@/lib/api-auth";

export async function GET() {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse || !session) return errorResponse!;

    const rules = await db.automationRule.findMany({
      where: getOwnerWhere(session),
      include: {
        campaignRules: {
          include: {
            campaign: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(rules);
  } catch (error: any) {
    console.error("GET rules error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const body = await request.json();
    const { name, status, triggerMetric, operator, value, action, actionValue } = body;

    const newRule = await db.automationRule.create({
      data: {
        ownerId: session.user.id,
        name,
        status: status !== undefined ? !!status : true,
        triggerMetric: triggerMetric as MetricType,
        operator: operator as RuleOperator,
        value: parseFloat(value),
        action: action as RuleAction,
        actionValue: actionValue !== undefined ? parseFloat(actionValue) : null,
      },
    });

    return NextResponse.json(newRule);
  } catch (error: any) {
    console.error("POST rule error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
