import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, requireEditor, isAdminRole } from "@/lib/api-auth";
import { parseServiceRules } from "@/lib/sheet-report";

export async function GET(request: Request) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse || !session) return errorResponse!;

    const { searchParams } = new URL(request.url);
    const requestedOwnerId = searchParams.get("ownerId");
    const includeMerged = searchParams.get("includeMerged") === "true";
    const isAdmin = isAdminRole(session.user.role);
    const targetOwnerId =
      isAdmin && requestedOwnerId ? requestedOwnerId : session.user.id;

    const config = await db.sheetReportConfig.findUnique({
      where: { ownerId: targetOwnerId },
    });

    // Nếu cần danh sách dịch vụ gộp của toàn bộ nhân sự (cho Tab Báo cáo theo Cơ sở)
    let mergedServices: Array<{ serviceName: string; keywords: string[] }> = [];
    if (includeMerged) {
      const configs = await db.sheetReportConfig.findMany({
        where: isAdmin ? {} : { ownerId: session.user.id },
        select: { services: true },
      });
      const map = new Map<string, { serviceName: string; keywords: Set<string> }>();
      for (const c of configs) {
        for (const rule of parseServiceRules(c.services)) {
          const key = rule.serviceName.trim().toLowerCase();
          const existing = map.get(key);
          if (existing) {
            for (const kw of rule.keywords) existing.keywords.add(kw);
          } else {
            map.set(key, {
              serviceName: rule.serviceName,
              keywords: new Set(rule.keywords),
            });
          }
        }
      }
      mergedServices = Array.from(map.values()).map((v) => ({
        serviceName: v.serviceName,
        keywords: Array.from(v.keywords),
      }));
    }

    // Nếu là Admin, trả thêm danh sách tất cả nhân sự để dễ chuyển qua lại cấu hình từng tab
    const staffList = isAdmin
      ? await db.user.findMany({
          where: { active: true },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            sheetConfig: {
              select: {
                enabled: true,
                sheetTabName: true,
                lastSyncedAt: true,
                lastSyncStatus: true,
              },
            },
          },
          orderBy: { createdAt: "asc" },
        })
      : [];

    return NextResponse.json({
      targetOwnerId,
      isAdmin,
      config: config
        ? {
            ...config,
            services: parseServiceRules(config.services),
          }
        : null,
      mergedServices,
      staffList,
    });
  } catch (error) {
    console.error("[Sheet Config GET] Lỗi:", error);
    return NextResponse.json(
      { error: "Không thể tải cấu hình Google Sheet." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const body = await request.json();
    const isAdmin = isAdminRole(session.user.role);
    const targetOwnerId =
      isAdmin && body.ownerId ? String(body.ownerId) : session.user.id;

    const webhookUrl = String(body.webhookUrl || "").trim();
    const webhookSecret = body.webhookSecret ? String(body.webhookSecret).trim() : null;
    const sheetTabName = String(body.sheetTabName || "").trim() || "Báo cáo";
    const staffLabel = String(body.staffLabel || "").trim();
    const sourceLabel = String(body.sourceLabel || "Facebook").trim() || "Facebook";
    const enabled = body.enabled !== false;
    const appendIfMissing = Boolean(body.appendIfMissing);
    const services = parseServiceRules(body.services);

    if (webhookUrl && !webhookUrl.startsWith("https://")) {
      return NextResponse.json(
        { error: "Đường link Apps Script Web App phải bắt đầu bằng https://." },
        { status: 400 }
      );
    }

    const saved = await db.sheetReportConfig.upsert({
      where: { ownerId: targetOwnerId },
      create: {
        ownerId: targetOwnerId,
        enabled,
        webhookUrl,
        webhookSecret,
        sheetTabName,
        staffLabel,
        sourceLabel,
        appendIfMissing,
        services: services as unknown as object,
      },
      update: {
        enabled,
        webhookUrl,
        webhookSecret,
        sheetTabName,
        staffLabel,
        sourceLabel,
        appendIfMissing,
        services: services as unknown as object,
      },
    });

    // Dọn tự động các dòng trống (0đ, 0 MSG, 0 Lượt mua) của những dịch vụ vừa bị xóa khỏi cấu hình nhân sự này
    const activeNames = services.map((s) => s.serviceName);
    await db.hourlyServiceReport.deleteMany({
      where: {
        ownerId: targetOwnerId,
        serviceName: { notIn: activeNames },
        spend: 0,
        msg: 0,
        purchases: 0,
      },
    });

    return NextResponse.json({
      success: true,
      config: {
        ...saved,
        services: parseServiceRules(saved.services),
      },
    });
  } catch (error) {
    console.error("[Sheet Config POST] Lỗi:", error);
    return NextResponse.json(
      { error: "Không thể lưu cấu hình Google Sheet." },
      { status: 500 }
    );
  }
}
