import { db } from "@/lib/db";
import { decryptToken, redactSecrets } from "@/lib/crypto";
import { resolveFacebookAdIdsBatch, type ResolvedFbAdInfo } from "@/lib/facebook-api";
import { adAccountMatchesAssignedIds, parseServiceRules } from "@/lib/sheet-report";

function normKey(s: string): string {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}

/**
 * Chuẩn hóa số điện thoại Việt Nam về dạng 0xxxxxxxxx (VD: +84 912.345.678 -> 0912345678)
 */
export function normalizeVnPhone(raw: unknown): string | null {
  const digits = String(raw || "").replace(/[^\d]/g, "");
  if (!digits) return null;
  let normalized = digits;
  if (normalized.startsWith("84") && normalized.length >= 10 && normalized.length <= 12) {
    normalized = "0" + normalized.slice(2);
  }
  if (normalized.length < 9 || normalized.length > 11) return null;
  return normalized;
}

/**
 * Kiểm tra kết nối tới Pancake Public API cho 1 Fanpage (`page_id` + `page_access_token`).
 */
export async function testPancakePageConnection(
  pageId: string,
  plainToken: string
): Promise<{ ok: boolean; apiVersion?: "v2" | "v1"; sampleCount?: number; error?: string }> {
  const cleanPageId = pageId.trim();
  const cleanToken = plainToken.trim();
  if (!cleanPageId || !cleanToken) {
    return { ok: false, error: "Thiếu Page ID hoặc Page Access Token." };
  }

  for (const version of ["v2", "v1"] as const) {
    try {
      const url = `https://pages.fm/api/public_api/${version}/pages/${encodeURIComponent(
        cleanPageId
      )}/conversations?page_access_token=${encodeURIComponent(cleanToken)}`;
      const res = await fetch(url);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data: any = await res.json().catch(() => ({}));
      if (res.ok && (Array.isArray(data?.conversations) || Array.isArray(data?.data))) {
        const list = Array.isArray(data?.conversations) ? data.conversations : data.data;
        return { ok: true, apiVersion: version, sampleCount: list.length };
      }
      if (res.status === 404 && version === "v2") {
        continue;
      }
      return {
        ok: false,
        error: redactSecrets(data?.message || data?.error || `Pancake API HTTP ${res.status}`),
      };
    } catch (err) {
      return {
        ok: false,
        error: redactSecrets(err) || "Không thể kết nối tới Pancake (pages.fm).",
      };
    }
  }

  return { ok: false, error: "Không thể kết nối Pancake Public API." };
}

/**
 * Kéo danh sách hội thoại có SĐT & `ad_id` từ Pancake trong N ngày gần nhất,
 * truy ngược Meta API lấy Chiến dịch + tự gán Nhân sự & Dịch vụ, lưu vào bảng `CustomerAttribution`.
 */
export async function syncPancakePageLeads(
  configId: string,
  daysBack = 7
): Promise<{
  ok: boolean;
  pageName?: string;
  fetchedConversations: number;
  savedLeads: number;
  resolvedAdsCount: number;
  error?: string;
}> {
  const cfg = await db.pancakePageConfig.findUnique({ where: { id: configId } });
  if (!cfg) {
    return {
      ok: false,
      fetchedConversations: 0,
      savedLeads: 0,
      resolvedAdsCount: 0,
      error: "Không tìm thấy cấu hình Fanpage Pancake.",
    };
  }

  const plainToken = decryptToken(cfg.pageAccessToken);
  if (!plainToken) {
    return {
      ok: false,
      pageName: cfg.pageName,
      fetchedConversations: 0,
      savedLeads: 0,
      resolvedAdsCount: 0,
      error: "Không thể giải mã Pancake Page Access Token.",
    };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const sinceSec = nowSec - Math.max(1, Math.min(60, daysBack)) * 86400;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const allConvs: any[] = [];
  let lastConvId: string | null = null;
  let apiVersion: "v2" | "v1" = "v2";

  for (let page = 0; page < 10; page++) {
    const base = `https://pages.fm/api/public_api/${apiVersion}/pages/${encodeURIComponent(
      cfg.pageId
    )}/conversations`;
    const qs = new URLSearchParams({
      page_access_token: plainToken,
      since: String(sinceSec),
      until: String(nowSec),
    });
    if (lastConvId) qs.set("last_conversation_id", lastConvId);

    const res = await fetch(`${base}?${qs.toString()}`);
    if (res.status === 404 && apiVersion === "v2" && page === 0) {
      apiVersion = "v1";
      page--;
      continue;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errMsg = redactSecrets(data?.message || data?.error || `Pancake HTTP ${res.status}`);
      await db.pancakePageConfig
        .update({ where: { id: cfg.id }, data: { lastSyncError: errMsg.slice(0, 500) } })
        .catch(() => {});
      return {
        ok: false,
        pageName: cfg.pageName,
        fetchedConversations: allConvs.length,
        savedLeads: 0,
        resolvedAdsCount: 0,
        error: errMsg,
      };
    }

    const batch = Array.isArray(data?.conversations)
      ? data.conversations
      : Array.isArray(data?.data)
      ? data.data
      : [];
    if (batch.length === 0) break;

    allConvs.push(...batch);
    const tail = batch[batch.length - 1];
    const nextId = tail?.id ? String(tail.id) : null;
    if (!nextId || nextId === lastConvId || batch.length < 30) break;
    lastConvId = nextId;
  }

  // Trích xuất (phone, adId, customerName, conversationId, updatedAt) từ danh sách hội thoại Pancake
  const leadByPhone = new Map<
    string,
    {
      phone: string;
      customerName: string | null;
      conversationId: string | null;
      adId: string | null;
      lastInteractionAt: Date;
    }
  >();

  for (const conv of allConvs) {
    const phonesRaw: unknown[] = [];
    if (Array.isArray(conv?.recent_phone_numbers)) {
      for (const p of conv.recent_phone_numbers) {
        phonesRaw.push(typeof p === "object" && p ? p.phone_number || p.captured || p.phone : p);
      }
    }
    if (Array.isArray(conv?.customers)) {
      for (const c of conv.customers) {
        if (Array.isArray(c?.phone_numbers)) phonesRaw.push(...c.phone_numbers);
        if (c?.phone) phonesRaw.push(c.phone);
      }
    }

    const phones = Array.from(
      new Set(phonesRaw.map(normalizeVnPhone).filter((x): x is string => Boolean(x)))
    );
    if (phones.length === 0) continue;

    // Trích xuất ad_id (ưu tiên phần tử mới nhất)
    let adId: string | null = null;
    if (Array.isArray(conv?.ad_ids) && conv.ad_ids.length > 0) {
      const latest = conv.ad_ids[conv.ad_ids.length - 1];
      const rawAd = typeof latest === "object" && latest ? latest.ad_id || latest.id : latest;
      if (rawAd && /^\d{6,}$/.test(String(rawAd).trim())) {
        adId = String(rawAd).trim();
      }
    } else if (conv?.ad_id && /^\d{6,}$/.test(String(conv.ad_id).trim())) {
      adId = String(conv.ad_id).trim();
    }

    const customerName =
      conv?.customers?.[0]?.name || conv?.from?.name || conv?.customer_name || null;
    const convId = conv?.id ? String(conv.id) : null;
    const updatedRaw = conv?.updated_at || conv?.inserted_at;
    const interactionDate = updatedRaw ? new Date(updatedRaw) : new Date();
    const safeDate = Number.isNaN(interactionDate.getTime()) ? new Date() : interactionDate;

    for (const phone of phones) {
      const prev = leadByPhone.get(phone);
      if (!prev || (!prev.adId && adId) || safeDate > prev.lastInteractionAt) {
        leadByPhone.set(phone, {
          phone,
          customerName: customerName ? String(customerName) : prev?.customerName || null,
          conversationId: convId || prev?.conversationId || null,
          adId: adId || prev?.adId || null,
          lastInteractionAt: safeDate,
        });
      }
    }
  }

  const leads = Array.from(leadByPhone.values());
  const adIdsToResolve = Array.from(
    new Set(leads.map((l) => l.adId).filter((x): x is string => Boolean(x)))
  );

  // Truy ngược Meta API cho toàn bộ ad_id thu được từ Pancake (50 ad_id / 1 request)
  let resolvedAdMap = new Map<string, ResolvedFbAdInfo>();
  if (adIdsToResolve.length > 0) {
    const sampleAcc = await db.adAccount.findFirst({
      where: { accessToken: { not: null } },
      select: { accessToken: true },
      orderBy: { updatedAt: "desc" },
    });
    if (sampleAcc?.accessToken) {
      resolvedAdMap = await resolveFacebookAdIdsBatch(adIdsToResolve, sampleAcc.accessToken);
    }
  }

  // Tải hồ sơ nhân sự (SheetReportConfig) để gán sẵn staffLabel & serviceName
  const profiles = await db.sheetReportConfig.findMany({
    where: { enabled: true },
    select: {
      id: true,
      profileName: true,
      staffLabel: true,
      staffKeywords: true,
      assignedAdAccountIds: true,
      services: true,
    },
  });

  let savedLeads = 0;
  for (const lead of leads) {
    const adInfo = lead.adId ? resolvedAdMap.get(lead.adId) : undefined;
    const adIdSuffix = lead.adId ? lead.adId.slice(-4) : null;

    let staffLabel: string | null = null;
    let serviceName: string | null = null;
    let matchedProfile: (typeof profiles)[number] | undefined;

    if (lead.adId || adInfo?.accountId) {
      const tokens = [lead.adId || "", adIdSuffix || "", adInfo?.accountId || ""].filter(Boolean);
      const matching = profiles.filter((p) =>
        tokens.some((tok) => adAccountMatchesAssignedIds(tok, p.assignedAdAccountIds))
      );
      if (matching.length === 1) {
        matchedProfile = matching[0];
      } else if (matching.length > 1 && adInfo?.campaignName) {
        const normCamp = normKey(adInfo.campaignName);
        matchedProfile =
          matching.find((p) =>
            (p.staffKeywords || p.staffLabel || p.profileName)
              .split(",")
              .map((k) => normKey(k))
              .filter(Boolean)
              .some((kw) => normCamp.includes(kw))
          ) || matching[0];
      } else if (matching.length > 1) {
        matchedProfile = matching[0];
      }
    }

    // Fallback khớp nhân sự theo tên chiến dịch nếu chưa gán ID bài QC
    if (!matchedProfile && adInfo?.campaignName) {
      const normCamp = normKey(adInfo.campaignName);
      matchedProfile = profiles.find((p) =>
        (p.staffKeywords || "")
          .split(",")
          .map((k) => normKey(k))
          .filter(Boolean)
          .some((kw) => normCamp.includes(kw))
      );
    }

    if (matchedProfile) {
      staffLabel = matchedProfile.staffLabel || matchedProfile.profileName;
    }

    if (adInfo?.campaignName) {
      const normCamp = normKey(adInfo.campaignName);
      const rules = parseServiceRules(matchedProfile?.services || profiles[0]?.services || []);
      const foundRule = rules.find((r) => r.keywords.some((kw) => normCamp.includes(normKey(kw))));
      if (foundRule) serviceName = foundRule.serviceName;
    }

    await db.customerAttribution.upsert({
      where: {
        pageId_phone: {
          pageId: cfg.pageId,
          phone: lead.phone,
        },
      },
      update: {
        customerName: lead.customerName || undefined,
        conversationId: lead.conversationId || undefined,
        adId: lead.adId || undefined,
        adIdSuffix: adIdSuffix || undefined,
        fbAccountId: adInfo?.accountId || undefined,
        campaignId: adInfo?.campaignId || undefined,
        campaignName: adInfo?.campaignName || undefined,
        staffLabel: staffLabel || undefined,
        serviceName: serviceName || undefined,
        lastInteractionAt: lead.lastInteractionAt,
      },
      create: {
        ownerId: cfg.ownerId,
        pageId: cfg.pageId,
        phone: lead.phone,
        customerName: lead.customerName,
        conversationId: lead.conversationId,
        adId: lead.adId,
        adIdSuffix,
        fbAccountId: adInfo?.accountId || null,
        campaignId: adInfo?.campaignId || null,
        campaignName: adInfo?.campaignName || null,
        staffLabel,
        serviceName,
        lastInteractionAt: lead.lastInteractionAt,
      },
    });
    savedLeads++;
  }

  await db.pancakePageConfig.update({
    where: { id: cfg.id },
    data: {
      lastSyncedAt: new Date(),
      lastSyncCount: savedLeads,
      lastSyncError: null,
    },
  });

  return {
    ok: true,
    pageName: cfg.pageName,
    fetchedConversations: allConvs.length,
    savedLeads,
    resolvedAdsCount: resolvedAdMap.size,
  };
}

/**
 * Truy ngược doanh thu từ danh sách SĐT (Tổng đài / Sheet Chốt Sale) qua bảng CustomerAttribution (Pancake)
 * -> Tự động cập nhật Khách đến & Doanh thu thực vào CẢ bảng `Campaign` (từng chiến dịch) VÀ bảng `HourlyServiceReport` (từng nhân sự)!
 */
export async function reconcileRevenueByPhones(params: {
  rows: Array<{
    phone: string;
    reportDate?: string;
    actualVisits?: number;
    actualRevenue: number;
    serviceName?: string;
    timeSlot?: "17h" | "24h";
  }>;
  ownerId?: string;
  isAdmin: boolean;
  mode?: "add" | "set";
}) {
  const isAddMode = params.mode !== "set";
  const defaultDateYmd = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const normalizedRows = params.rows
    .slice(0, 300)
    .map((r) => ({
      rawPhone: r.phone,
      phone: normalizeVnPhone(r.phone),
      reportDate:
        r.reportDate && /^\d{4}-\d{2}-\d{2}$/.test(r.reportDate) ? r.reportDate : defaultDateYmd,
      actualVisits: Math.max(0, Math.round(Number(r.actualVisits ?? 1) || 0)),
      actualRevenue: Math.max(0, Math.round(Number(r.actualRevenue) || 0)),
      serviceName: r.serviceName ? String(r.serviceName).trim() : "",
      timeSlot: r.timeSlot === "17h" || r.timeSlot === "24h" ? r.timeSlot : undefined,
    }));

  const uniquePhones = Array.from(
    new Set(normalizedRows.map((r) => r.phone).filter((p): p is string => Boolean(p)))
  );

  const attributions =
    uniquePhones.length > 0
      ? await db.customerAttribution.findMany({
          where: {
            phone: { in: uniquePhones },
            ...(params.isAdmin ? {} : { ownerId: params.ownerId }),
          },
          orderBy: { lastInteractionAt: "desc" },
        })
      : [];

  const attrByPhone = new Map<string, (typeof attributions)[number]>();
  for (const a of attributions) {
    if (!attrByPhone.has(a.phone) || (!attrByPhone.get(a.phone)?.adId && a.adId)) {
      attrByPhone.set(a.phone, a);
    }
  }

  let matchedCount = 0;
  let unmatchedCount = 0;
  let updatedCampaigns = 0;
  let updatedStaffReports = 0;
  const details: Array<{
    phone: string;
    matched: boolean;
    adIdSuffix: string;
    campaignName: string;
    staffLabel: string;
    serviceName: string;
    revenue: number;
  }> = [];

  const now = new Date();

  for (const row of normalizedRows) {
    if (!row.phone) {
      unmatchedCount++;
      details.push({
        phone: row.rawPhone,
        matched: false,
        adIdSuffix: "—",
        campaignName: "SĐT không hợp lệ",
        staffLabel: "—",
        serviceName: "—",
        revenue: row.actualRevenue,
      });
      continue;
    }

    const attr = attrByPhone.get(row.phone);
    if (!attr) {
      unmatchedCount++;
      details.push({
        phone: row.phone,
        matched: false,
        adIdSuffix: "—",
        campaignName: "Chưa thấy SĐT này trong Pancake",
        staffLabel: "—",
        serviceName: row.serviceName || "—",
        revenue: row.actualRevenue,
      });
      continue;
    }

    matchedCount++;
    const resolvedService = row.serviceName || attr.serviceName || "";
    const resolvedStaff = attr.staffLabel || "";

    // 1. Ghi vào CustomerAttribution (và cập nhật biến attr trong RAM để cộng dồn chuẩn nếu 1 khách có 2 lần thanh toán trong cùng 1 lượt)
    const nextAttrVisits = isAddMode ? attr.actualVisits + row.actualVisits : row.actualVisits;
    const nextAttrRevenue = isAddMode ? attr.actualRevenue + row.actualRevenue : row.actualRevenue;
    await db.customerAttribution.update({
      where: { id: attr.id },
      data: {
        actualVisits: nextAttrVisits,
        actualRevenue: nextAttrRevenue,
        serviceName: resolvedService || attr.serviceName,
        reconciledAt: now,
      },
    });
    attr.actualVisits = nextAttrVisits;
    attr.actualRevenue = nextAttrRevenue;

    // 2. Ghi trực tiếp vào bảng Campaign (từng chiến dịch) nếu có campaignId
    if (attr.campaignId) {
      const dbCamps = await db.campaign.findMany({
        where: {
          id: { endsWith: `_${attr.campaignId}` },
          ...(params.isAdmin ? {} : { adAccount: { ownerId: params.ownerId } }),
        },
        select: { id: true, actualVisits: true, actualRevenue: true },
      });

      for (const camp of dbCamps) {
        await db.campaign.update({
          where: { id: camp.id },
          data: {
            actualVisits: isAddMode ? camp.actualVisits + row.actualVisits : row.actualVisits,
            actualRevenue: isAddMode ? camp.actualRevenue + row.actualRevenue : row.actualRevenue,
          },
        });
        updatedCampaigns++;
      }
    }

    // 3. Ghi vào bảng HourlyServiceReport (tổng hợp từng nhân sự & dịch vụ)
    if (resolvedStaff || resolvedService) {
      const candidates = await db.hourlyServiceReport.findMany({
        where: {
          reportDate: row.reportDate,
          ...(row.timeSlot ? { timeSlot: row.timeSlot } : {}),
          ...(params.isAdmin ? {} : { ownerId: params.ownerId }),
        },
        select: {
          id: true,
          timeSlot: true,
          staffLabel: true,
          serviceName: true,
          actualVisits: true,
          actualRevenue: true,
        },
      });

      const staffKey = normKey(resolvedStaff);
      const svcKey = normKey(resolvedService);
      const matchedReport = candidates.filter((c) => {
        const cStaff = normKey(c.staffLabel);
        const cSvc = normKey(c.serviceName);
        const staffOk =
          !staffKey ||
          (cStaff.length > 0 &&
            (cStaff === staffKey || cStaff.includes(staffKey) || staffKey.includes(cStaff)));
        const svcOk =
          !svcKey ||
          (cSvc.length > 0 && (cSvc === svcKey || cSvc.includes(svcKey) || svcKey.includes(cSvc)));
        return staffOk && svcOk;
      });

      const target =
        (!row.timeSlot ? matchedReport.find((m) => m.timeSlot === "24h") : null) ||
        matchedReport[0];

      if (target) {
        await db.hourlyServiceReport.update({
          where: { id: target.id },
          data: {
            actualVisits: isAddMode ? target.actualVisits + row.actualVisits : row.actualVisits,
            actualRevenue: isAddMode ? target.actualRevenue + row.actualRevenue : row.actualRevenue,
            actualUpdatedAt: now,
          },
        });
        updatedStaffReports++;
      }
    }

    details.push({
      phone: row.phone,
      matched: true,
      adIdSuffix: attr.adIdSuffix || (attr.adId ? attr.adId.slice(-4) : "—"),
      campaignName: attr.campaignName || "Chưa gắn chiến dịch",
      staffLabel: resolvedStaff || "Chưa gắn nhân sự",
      serviceName: resolvedService || "—",
      revenue: row.actualRevenue,
    });
  }

  return {
    success: true,
    matchedCount,
    unmatchedCount,
    updatedCampaigns,
    updatedStaffReports,
    details,
    message: `Khớp thành công ${matchedCount}/${normalizedRows.length} SĐT → cập nhật ${updatedCampaigns} chiến dịch & ${updatedStaffReports} dòng báo cáo nhân sự.`,
  };
}
