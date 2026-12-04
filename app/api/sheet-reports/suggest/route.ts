import { NextResponse } from "next/server";
import { requireEditor, isAdminRole } from "@/lib/api-auth";
import { suggestServicesForOwner } from "@/lib/sheet-report";

export async function POST(request: Request) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const body = await request.json().catch(() => ({}));
    const isAdmin = isAdminRole(session.user.role);
    const targetOwnerId =
      isAdmin && body.ownerId ? String(body.ownerId) : session.user.id;
    const staffKeywords = typeof body.staffKeywords === "string" ? body.staffKeywords : "";
    const branchFilter = typeof body.branchFilter === "string" ? body.branchFilter : "ALL";

    const result = await suggestServicesForOwner(targetOwnerId, {
      staffKeywords,
      branchFilter,
    });
    return NextResponse.json({
      success: true,
      ownerId: targetOwnerId,
      ...result,
    });
  } catch (error) {
    console.error("[Sheet Suggest] Lỗi:", error);
    return NextResponse.json(
      { error: "Không thể quét gợi ý từ khóa từ chiến dịch." },
      { status: 500 }
    );
  }
}
