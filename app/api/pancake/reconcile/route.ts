import { NextResponse } from "next/server";
import { requireCronOrEditor, isAdminRole } from "@/lib/api-auth";
import { reconcileRevenueByPhones } from "@/lib/pancake";
import { redactSecrets } from "@/lib/crypto";

/**
 * POST /api/pancake/reconcile
 * Nhận danh sách SĐT + Doanh thu thực (từ giao diện dán nhanh hoặc Webhook Tổng đài / CRM qua Bearer CRON_SECRET)
 * -> Tự động truy ngược bảng CustomerAttribution (Pancake) để chia Doanh thu thực vào:
 *    (1) Từng chiến dịch (`Campaign.actualRevenue` / `actualVisits`)
 *    (2) Từng nhân sự & dịch vụ (`HourlyServiceReport.actualRevenue` / `actualVisits`)
 */
export async function POST(request: Request) {
  try {
    const { isCron, session, errorResponse } = await requireCronOrEditor(request);
    if (errorResponse) return errorResponse;

    const body = await request.json().catch(() => ({}));
    if (!Array.isArray(body.rows) || body.rows.length === 0) {
      return NextResponse.json(
        { success: false, error: "Vui lòng gửi mảng rows gồm phone và actualRevenue." },
        { status: 400 }
      );
    }

    const result = await reconcileRevenueByPhones({
      rows: body.rows,
      ownerId: session?.user?.id,
      isAdmin: isCron || isAdminRole(session?.user?.role),
      mode: body.mode === "set" ? "set" : "add",
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("[Pancake Reconcile POST] Lỗi:", redactSecrets(error));
    return NextResponse.json(
      { success: false, error: "Không thể đối soát doanh thu theo SĐT." },
      { status: 500 }
    );
  }
}
