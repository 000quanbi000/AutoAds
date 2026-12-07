import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { type MetricType, type RuleOperator, type RuleAction } from "@prisma/client";
import { requireEditor, isAdminRole } from "@/lib/api-auth";
import { redactSecrets } from "@/lib/crypto";

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const { id } = await params;
    const existingRule = await db.automationRule.findUnique({ where: { id } });
    if (!existingRule) {
      return NextResponse.json({ success: false, error: "Không tìm thấy quy tắc." }, { status: 404 });
    }
    if (!isAdminRole(session.user.role) && existingRule.ownerId !== session.user.id) {
      return NextResponse.json(
        { success: false, error: "Bạn không có quyền sửa quy tắc của nhân sự khác." },
        { status: 403 }
      );
    }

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
  } catch (error: unknown) {
    console.error("PUT rule error:", redactSecrets(error));
    return NextResponse.json({ success: false, error: "Không thể cập nhật quy tắc." }, { status: 500 });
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
    const existingRule = await db.automationRule.findUnique({ where: { id } });
    if (!existingRule) {
      return NextResponse.json({ success: false, error: "Không tìm thấy quy tắc." }, { status: 404 });
    }
    if (!isAdminRole(session.user.role) && existingRule.ownerId !== session.user.id) {
      return NextResponse.json(
        { success: false, error: "Bạn không có quyền xóa quy tắc của nhân sự khác." },
        { status: 403 }
      );
    }

    await db.automationRule.delete({
      where: { id },
    });
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error("DELETE rule error:", redactSecrets(error));
    return NextResponse.json({ success: false, error: "Không thể xóa quy tắc." }, { status: 500 });
  }
}
