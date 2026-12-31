import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireCronOrEditor, isAdminRole } from "@/lib/api-auth";
import {
  adAccountMatchesAssignedIds,
  parseServiceRules,
} from "@/lib/sheet-report";
import {
  resolveFacebookAdIdsBatch,
  findFacebookAdsBySuffixesBatch,
  type ResolvedFbAdInfo,
} from "@/lib/facebook-api";

function normKey(s: string): string {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}

/**
 * POST /api/sheet-reports/actuals
 * Hỗ trợ 2 chế độ:
 * 1) Cập nhật trực tiếp từ giao diện App theo ID dòng:
 *    { items: [{ id: string, actualVisits: number, actualRevenue: number }] }
 * 2) Đồng bộ / Chia doanh thu 2 chiều (từ giao diện Nhập theo ID Ads, Google Sheet Chốt Sale hoặc CRM):
 *    {
 *      mode?: "set" | "add", // "set" ghi đè (mặc định), "add" cộng dồn thêm đơn mới
 *      rows: [{
 *        reportDate: "YYYY-MM-DD",
 *        staffLabel?: "Quân",
 *        adAccountSuffix?: "0397", // 4-5 số cuối ID Ads hoặc full act_xxx
 *        adId?: "1202...",          // ID bài quảng cáo Facebook (tự gọi Meta API truy ra TKQC + Chiến dịch + Nhân sự + Dịch vụ!)
 *        serviceName?: "Mũi",
 *        timeSlot?: "17h" | "24h",
 *        actualVisits: number,
 *        actualRevenue: number
 *      }]
 *    }
 */
export async function POST(request: Request) {
  try {
    const { isCron, session, errorResponse } = await requireCronOrEditor(request);
    if (errorResponse) return errorResponse;

    const body = await request.json().catch(() => ({}));
    const isAdmin = isCron || isAdminRole(session?.user?.role);

    // ── CHẾ ĐỘ 1: CẬP NHẬT THEO ID DÒNG TỪ GIAO DIỆN APP ──
    if (Array.isArray(body.items) && body.items.length > 0) {
      let updatedCount = 0;
      const now = new Date();

      for (const raw of body.items.slice(0, 200)) {
        const id = String(raw?.id || "").trim();
        if (!id) continue;

        const existing = await db.hourlyServiceReport.findUnique({
          where: { id },
          select: { id: true, ownerId: true },
        });
        if (!existing) continue;
        if (!isAdmin && existing.ownerId !== session?.user?.id) continue;

        const actualVisits = Math.max(0, Math.round(Number(raw.actualVisits) || 0));
        const actualRevenue = Math.max(0, Math.round(Number(raw.actualRevenue) || 0));

        await db.hourlyServiceReport.update({
          where: { id },
          data: {
            actualVisits,
            actualRevenue,
            actualUpdatedAt: now,
          },
        });
        updatedCount++;
      }

      return NextResponse.json({
        success: true,
        updatedCount,
        message: `Đã lưu đối soát Khách đến & Doanh thu thực cho ${updatedCount} dòng.`,
      });
    }

    // ── CHẾ ĐỘ 2: CHIA DOANH THU THEO ID ADS (4 SỐ CUỐI / AD_ID) HOẶC ĐỒNG BỘ 2 CHIỀU CRM/SHEET ──
    if (Array.isArray(body.rows) && body.rows.length > 0) {
      const incoming = body.rows.slice(0, 300);
      const isAddMode = body.mode === "add";

      const dates = Array.from(
        new Set(
          incoming
            .map((r: Record<string, unknown>) => String(r?.reportDate || "").trim())
            .filter((d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d))
        )
      ) as string[];

      if (dates.length === 0) {
        return NextResponse.json(
          { success: false, error: "Thiếu reportDate hợp lệ (YYYY-MM-DD) trong rows." },
          { status: 400 }
        );
      }

      // 1. Truy tìm qua Meta Graph API:
      //    - Full Ad ID (>= 10 chữ số) -> resolveFacebookAdIdsBatch (1 request cho 50 ID)
      //    - 4-5 số cuối ID Bài quảng cáo (4-9 chữ số) -> findFacebookAdsBySuffixesBatch (quét Batch 25 TKQC/request)
      const fullAdIdsToResolve = incoming
        .map((r: Record<string, unknown>) => String(r?.adId || "").trim())
        .filter((x: string) => /^\d{10,}$/.test(x));

      const shortAdSuffixesToResolve = incoming
        .map((r: Record<string, unknown>) =>
          String(r?.adId || r?.adAccountSuffix || r?.fbAccountId || "")
            .trim()
            .replace(/^act_/i, "")
        )
        .filter((x: string) => /^\d{4,9}$/.test(x));

      let resolvedAdMap = new Map<string, ResolvedFbAdInfo>();
      let resolvedSuffixAdsMap = new Map<string, ResolvedFbAdInfo[]>();

      if (fullAdIdsToResolve.length > 0 || shortAdSuffixesToResolve.length > 0) {
        const connectedAccounts = await db.adAccount.findMany({
          where: {
            fbAccountId: { not: null },
            accessToken: { not: null },
            ...(isAdmin ? {} : { ownerId: session?.user?.id }),
          },
          select: { fbAccountId: true, accessToken: true },
          orderBy: { updatedAt: "desc" },
        });

        if (fullAdIdsToResolve.length > 0 && connectedAccounts[0]?.accessToken) {
          resolvedAdMap = await resolveFacebookAdIdsBatch(
            fullAdIdsToResolve,
            connectedAccounts[0].accessToken
          );
        }

        if (shortAdSuffixesToResolve.length > 0 && connectedAccounts.length > 0) {
          resolvedSuffixAdsMap = await findFacebookAdsBySuffixesBatch(
            shortAdSuffixesToResolve,
            connectedAccounts
          );
        }
      }

      // 2. Tải danh sách Hồ sơ nhân sự (SheetReportConfig) để map 4 số cuối ID Ads -> staffLabel & serviceName
      const profiles = await db.sheetReportConfig.findMany({
        where: isAdmin ? {} : { ownerId: session?.user?.id },
        select: {
          id: true,
          ownerId: true,
          profileName: true,
          staffLabel: true,
          staffKeywords: true,
          assignedAdAccountIds: true,
          branchFilter: true,
          services: true,
        },
      });

      const candidates = await db.hourlyServiceReport.findMany({
        where: {
          reportDate: { in: dates },
          ...(isAdmin ? {} : { ownerId: session?.user?.id }),
        },
        select: {
          id: true,
          reportDate: true,
          timeSlot: true,
          staffLabel: true,
          serviceName: true,
          actualVisits: true,
          actualRevenue: true,
        },
      });

      let updatedCount = 0;
      let unmatchedCount = 0;
      const resolvedDetails: Array<{
        inputId: string;
        staff: string;
        service: string;
        visits: number;
        revenue: number;
        matched: boolean;
      }> = [];
      const now = new Date();

      for (const raw of incoming) {
        const reportDate = String(raw?.reportDate || "").trim();
        let staffLabelInput = String(raw?.staffLabel || "").trim();
        let serviceNameInput = String(raw?.serviceName || "").trim();
        let adAccountSuffix = String(raw?.adAccountSuffix || raw?.fbAccountId || "")
          .trim()
          .replace(/^act_/i, "");
        const adId = String(raw?.adId || "").trim();
        const preferredSlot =
          raw?.timeSlot === "17h" || raw?.timeSlot === "24h" ? String(raw.timeSlot) : null;

        // Nếu có full adId hoặc 4-5 số cuối ID bài quảng cáo -> lấy thông tin bài QC & chiến dịch từ Meta API
        const lookupKey = adId || adAccountSuffix;
        const suffixMatches = lookupKey ? resolvedSuffixAdsMap.get(lookupKey) || [] : [];
        let adInfo: ResolvedFbAdInfo | undefined = adId ? resolvedAdMap.get(adId) : undefined;
        if (!adInfo && suffixMatches.length > 0) {
          adInfo = suffixMatches[0];
        }

        // Nếu có ID (4-5 số cuối ID bài QC hoặc accountId) -> tìm hồ sơ nhân sự khớp trong assignedAdAccountIds
        let matchedProfile: (typeof profiles)[number] | undefined;
        const idTokensForProfile = [lookupKey, adInfo?.adId || "", adInfo?.accountId || ""].filter(
          Boolean
        );
        if (idTokensForProfile.length > 0 && !staffLabelInput) {
          const matchingProfiles = profiles.filter((p) =>
            idTokensForProfile.some((tok) => adAccountMatchesAssignedIds(tok, p.assignedAdAccountIds))
          );
          if (matchingProfiles.length === 1) {
            matchedProfile = matchingProfiles[0];
          } else if (matchingProfiles.length > 1 && adInfo?.campaignName) {
            // Nếu đuôi ID dùng chung (VD 0589 giữa Tuấn Anh & Khôi) -> phân biệt bằng tên chiến dịch từ Meta API
            const normCamp = normKey(adInfo.campaignName);
            matchedProfile =
              matchingProfiles.find((p) =>
                (p.staffKeywords || p.staffLabel || p.profileName)
                  .split(",")
                  .map((k) => normKey(k))
                  .filter(Boolean)
                  .some((kw) => normCamp.includes(kw))
              ) || matchingProfiles[0];
          } else if (matchingProfiles.length > 1) {
            matchedProfile = matchingProfiles[0];
          }

          if (matchedProfile) {
            staffLabelInput = matchedProfile.staffLabel || matchedProfile.profileName;
          }
        }

        // Nếu chưa có serviceName nhưng có campaignName từ Meta API -> tự khớp theo bộ dịch vụ của hồ sơ
        if (!serviceNameInput && adInfo?.campaignName) {
          const normCamp = normKey(adInfo.campaignName);
          const rules = parseServiceRules(matchedProfile?.services || profiles[0]?.services || []);
          const foundRule = rules.find((r) =>
            r.keywords.some((kw) => normCamp.includes(normKey(kw)))
          );
          if (foundRule) {
            serviceNameInput = foundRule.serviceName;
          }
        }

        const staffKey = normKey(staffLabelInput);
        const serviceKey = normKey(serviceNameInput);
        const actualVisits = Math.max(0, Math.round(Number(raw.actualVisits) || 0));
        const actualRevenue = Math.max(0, Math.round(Number(raw.actualRevenue) || 0));

        if (!reportDate || (!staffKey && !serviceKey)) {
          unmatchedCount++;
          resolvedDetails.push({
            inputId: adId || adAccountSuffix || staffLabelInput || "—",
            staff: staffLabelInput || "Không rõ nhân sự",
            service: serviceNameInput || "Không rõ dịch vụ",
            visits: actualVisits,
            revenue: actualRevenue,
            matched: false,
          });
          continue;
        }

        const matched = candidates.filter((c) => {
          if (c.reportDate !== reportDate) return false;
          if (preferredSlot && c.timeSlot !== preferredSlot) return false;
          const cStaff = normKey(c.staffLabel);
          const cSvc = normKey(c.serviceName);
          const staffOk =
            !staffKey ||
            (cStaff.length > 0 &&
              (cStaff === staffKey || cStaff.includes(staffKey) || staffKey.includes(cStaff)));
          const svcOk =
            !serviceKey ||
            (cSvc.length > 0 &&
              (cSvc === serviceKey || cSvc.includes(serviceKey) || serviceKey.includes(cSvc)));
          return staffOk && svcOk;
        });

        if (matched.length === 0) {
          unmatchedCount++;
          resolvedDetails.push({
            inputId: adId || adAccountSuffix || staffLabelInput,
            staff: staffLabelInput || "Chưa khớp hồ sơ",
            service: serviceNameInput || "Chưa khớp dịch vụ",
            visits: actualVisits,
            revenue: actualRevenue,
            matched: false,
          });
          continue;
        }

        const target =
          (!preferredSlot ? matched.find((m) => m.timeSlot === "24h") : null) || matched[0];

        const nextVisits = isAddMode ? (target.actualVisits || 0) + actualVisits : actualVisits;
        const nextRevenue = isAddMode ? (target.actualRevenue || 0) + actualRevenue : actualRevenue;

        await db.hourlyServiceReport.update({
          where: { id: target.id },
          data: {
            actualVisits: nextVisits,
            actualRevenue: nextRevenue,
            actualUpdatedAt: now,
          },
        });
        // Cập nhật bản nhớ tạm để nếu có nhiều dòng cùng ngày/NV/dịch vụ trong 1 lượt `mode: "add"` thì cộng dồn chính xác
        target.actualVisits = nextVisits;
        target.actualRevenue = nextRevenue;

        updatedCount++;
        resolvedDetails.push({
          inputId: adId || adAccountSuffix || staffLabelInput,
          staff: target.staffLabel,
          service: target.serviceName,
          visits: actualVisits,
          revenue: actualRevenue,
          matched: true,
        });
      }

      return NextResponse.json({
        success: true,
        updatedCount,
        unmatchedCount,
        resolvedDetails,
        message: `Đã tự động chia & đối soát thành công ${updatedCount} dòng (không khớp: ${unmatchedCount}).`,
      });
    }

    return NextResponse.json(
      { success: false, error: "Payload phải chứa mảng items hoặc rows." },
      { status: 400 }
    );
  } catch (error) {
    console.error("[Sheet Actuals POST] Lỗi:", error);
    return NextResponse.json(
      { success: false, error: "Không thể cập nhật số liệu đối soát thực tế." },
      { status: 500 }
    );
  }
}
