import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, requireEditor, isAdminRole } from "@/lib/api-auth";
import { encryptToken } from "@/lib/crypto";
import { parseServiceRules } from "@/lib/sheet-report";

function isAllowedAppsScriptUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return host === "script.google.com" || host === "script.googleusercontent.com";
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse || !session) return errorResponse!;

    const { searchParams } = new URL(request.url);
    const requestedConfigId = searchParams.get("configId");
    const includeMerged = searchParams.get("includeMerged") === "true";
    const isAdmin = isAdminRole(session.user.role);

    const rawProfiles = await db.sheetReportConfig.findMany({
      where: isAdmin ? {} : { ownerId: session.user.id },
      include: {
        owner: { select: { id: true, name: true, email: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    const profiles = rawProfiles.map((p) => ({
      ...p,
      // Không bao giờ trả webhookSecret gốc ra trình duyệt
      webhookSecret: "",
      hasWebhookSecret: Boolean(p.webhookSecret),
      services: parseServiceRules(p.services),
    }));

    const activeConfig =
      (requestedConfigId
        ? profiles.find((p) => p.id === requestedConfigId)
        : profiles[0]) || null;

    let mergedServices: Array<{ serviceName: string; keywords: string[] }> = [];
    if (includeMerged) {
      const map = new Map<string, { serviceName: string; keywords: Set<string> }>();
      for (const p of profiles) {
        for (const rule of p.services) {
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

    return NextResponse.json({
      isAdmin,
      currentUserId: session.user.id,
      profiles,
      config: activeConfig,
      mergedServices,
    });
  } catch (error) {
    console.error("[Sheet Config GET] Lỗi:", error);
    return NextResponse.json(
      { error: "Không thể tải danh sách hồ sơ cấu hình báo cáo." },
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

    const configId = body.configId && body.configId !== "new" ? String(body.configId) : null;
    const profileName =
      String(body.profileName || body.staffLabel || body.sheetTabName || "Hồ sơ mới").trim();
    const staffKeywords = String(body.staffKeywords || "").trim();
    const assignedAdAccountIds = String(body.assignedAdAccountIds || "")
      .split(/[\s,;]+/)
      .map((x) => x.trim().replace(/^act_/i, ""))
      .filter(Boolean)
      .join(", ");
    const rawBranch = String(body.branchFilter || "ALL").toUpperCase();
    const branchFilter = rawBranch === "HN" || rawBranch === "HCM" ? rawBranch : "ALL";
    const webhookUrl = String(body.webhookUrl || "").trim();
    const webhookSecret = body.webhookSecret ? String(body.webhookSecret).trim() : null;
    const sheetTabName = String(body.sheetTabName || "").trim() || profileName;
    const staffLabel = String(body.staffLabel || "").trim() || profileName;
    const sourceLabel = String(body.sourceLabel || "Facebook").trim() || "Facebook";
    const enabled = body.enabled !== false;
    const appendIfMissing = Boolean(body.appendIfMissing);
    const services = parseServiceRules(body.services);

    if (webhookUrl && !isAllowedAppsScriptUrl(webhookUrl)) {
      return NextResponse.json(
        {
          error:
            "Đường link Apps Script Web App không hợp lệ (chỉ chấp nhận https://script.google.com/...).",
        },
        { status: 400 }
      );
    }

    const encryptedWebhookSecret = webhookSecret ? encryptToken(webhookSecret) : null;

    let saved;
    if (configId) {
      const existing = await db.sheetReportConfig.findUnique({ where: { id: configId } });
      if (!existing) {
        return NextResponse.json({ error: "Không tìm thấy hồ sơ cần cập nhật." }, { status: 404 });
      }
      if (!isAdmin && existing.ownerId !== session.user.id) {
        return NextResponse.json({ error: "Không có quyền sửa hồ sơ này." }, { status: 403 });
      }

      saved = await db.sheetReportConfig.update({
        where: { id: configId },
        data: {
          profileName,
          staffKeywords,
          assignedAdAccountIds,
          branchFilter,
          enabled,
          webhookUrl,
          // Nếu để trống khi cập nhật thì giữ nguyên secret đã mã hóa cũ
          webhookSecret: encryptedWebhookSecret ?? existing.webhookSecret,
          sheetTabName,
          staffLabel,
          sourceLabel,
          appendIfMissing,
          services: services as unknown as object,
        },
      });
    } else {
      const targetOwnerId =
        isAdmin && body.ownerId ? String(body.ownerId) : session.user.id;
      saved = await db.sheetReportConfig.create({
        data: {
          ownerId: targetOwnerId,
          profileName,
          staffKeywords,
          assignedAdAccountIds,
          branchFilter,
          enabled,
          webhookUrl,
          webhookSecret: encryptedWebhookSecret,
          sheetTabName,
          staffLabel,
          sourceLabel,
          appendIfMissing,
          services: services as unknown as object,
        },
      });
    }

    // Dọn tự động các dòng trống (0đ, 0 MSG, 0 BĐTT) của những dịch vụ vừa bị xóa khỏi hồ sơ này
    const activeNames = services.map((s) => s.serviceName);
    await db.hourlyServiceReport.deleteMany({
      where: {
        ownerId: saved.ownerId,
        staffLabel: saved.staffLabel,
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
        webhookSecret: "",
        hasWebhookSecret: Boolean(saved.webhookSecret),
        services: parseServiceRules(saved.services),
      },
    });
  } catch (error) {
    console.error("[Sheet Config POST] Lỗi:", error);
    return NextResponse.json(
      { error: "Không thể lưu hồ sơ báo cáo." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Thiếu ID hồ sơ cần xóa." }, { status: 400 });
    }

    const existing = await db.sheetReportConfig.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Không tìm thấy hồ sơ." }, { status: 404 });
    }

    if (!isAdminRole(session.user.role) && existing.ownerId !== session.user.id) {
      return NextResponse.json({ error: "Không có quyền xóa hồ sơ này." }, { status: 403 });
    }

    await db.sheetReportConfig.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[Sheet Config DELETE] Lỗi:", error);
    return NextResponse.json(
      { error: "Không thể xóa hồ sơ." },
      { status: 500 }
    );
  }
}
