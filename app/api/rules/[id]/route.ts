import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { type MetricType, type RuleOperator, type RuleAction } from "@prisma/client";
import { requireEditor } from "@/lib/api-auth";

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { errorResponse } = await requireEditor();
    if (errorResponse) return errorResponse;

    const { id } = await params;
    const body = await request.json();
    const { name, status, triggerMetric, operator, value, action, actionValue } = body;

    const updateData: Record<string, any> = {};
    if (name !== undefined) updateData.name = name;
    if (status !== undefined) updateData.status = !!status;
    if (triggerMetric !== undefined) updateData.triggerMetric = triggerMetric as MetricType;
    if (operator !== undefined) updateData.operator = operator as RuleOperator;
    if (value !== undefined) updateData.value = parseFloat(value);
    if (action !== undefined) updateData.action = action as RuleAction;
    if (actionValue !== undefined) {
      updateData.actionValue = actionValue !== null ? parseFloat(actionValue) : null;
    }

    const updated = await db.automationRule.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error("PUT rule error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { errorResponse } = await requireEditor();
    if (errorResponse) return errorResponse;

    const { id } = await params;
    await db.automationRule.delete({
      where: { id },
    });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("DELETE rule error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
