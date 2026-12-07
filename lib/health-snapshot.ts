import { db } from "@/lib/db";
import { getFbAccountStatusLabel, extractRawFbCampaignId } from "@/lib/facebook-api";
import {
  evaluateCampaignHealth,
  detectStaffTag,
  detectBranchCode,
  type HealthGrade,
  type StaffProfileTag,
} from "@/lib/campaign-health";

export async function getStaffProfileTags(ownerId?: string): Promise<StaffProfileTag[]> {
  const sheetProfiles = await db.sheetReportConfig.findMany({
    where: ownerId ? { ownerId } : {},
    select: {
      staffLabel: true,
      profileName: true,
      staffKeywords: true,
    },
    orderBy: { createdAt: "asc" },
  });

  const staffMap = new Map<string, Set<string>>();
  for (const p of sheetProfiles) {
    const label = (p.staffLabel || p.profileName || "").trim();
    if (!label) continue;
    const set = staffMap.get(label) || new Set<string>();
    const kws = (p.staffKeywords || "")
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean);
    if (kws.length > 0) {
      for (const kw of kws) set.add(kw);
    } else {
      set.add(label);
    }
    staffMap.set(label, set);
  }

  return Array.from(staffMap.entries()).map(([label, kwSet]) => ({
    label,
    keywords: Array.from(kwSet),
  }));
}

export async function buildHealthSnapshot(ownerId?: string) {
  const [accounts, campaigns, staffProfiles] = await Promise.all([
    db.adAccount.findMany({
      where: ownerId ? { ownerId } : {},
      select: {
        id: true,
        fbAccountId: true,
        name: true,
        fbAccountStatus: true,
        balance: true,
        currency: true,
      },
    }),
    db.campaign.findMany({
      where: {
        ...(ownerId ? { adAccount: { ownerId } } : {}),
        spend: { gt: 50000 },
      },
      include: {
        adAccount: { select: { name: true, fbAccountId: true, currency: true } },
      },
      orderBy: { spend: "desc" },
    }),
    getStaffProfileTags(ownerId),
  ]);

  const unhealthyMap = new Map<
    string,
    {
      id: string;
      fbAccountId: string;
      name: string;
      fbAccountStatus: number;
      statusLabel: string;
      severity: "ok" | "warning" | "danger";
      balance: number;
      currency: string;
    }
  >();

  for (const acc of accounts) {
    if ((acc.fbAccountStatus || 1) !== 1) {
      const key = (acc.fbAccountId || acc.id).replace(/^act_/, "");
      const meta = getFbAccountStatusLabel(acc.fbAccountStatus || 1);
      unhealthyMap.set(key, {
        id: acc.id,
        fbAccountId: acc.fbAccountId || acc.id,
        name: acc.name,
        fbAccountStatus: acc.fbAccountStatus,
        statusLabel: meta.label,
        severity: meta.severity,
        balance: acc.balance,
        currency: acc.currency,
      });
    }
  }

  const scoredMap = new Map<
    string,
    {
      id: string;
      name: string;
      adAccountName: string;
      staffName: string;
      branch: "HN" | "HCM" | "OTHER";
      spend: number;
      messagingConversations: number;
      conversions: number;
      cpa: number;
      frequency: number;
      ctr: number;
      cpm: number;
      score: number;
      grade: HealthGrade;
      gradeLabel: string;
      actionHint: string;
      reasons: string[];
    }
  >();

  for (const c of campaigns) {
    const rawId = extractRawFbCampaignId(c.id);
    const existing = scoredMap.get(rawId);
    if (existing && existing.spend >= c.spend) continue;

    const evalRes = evaluateCampaignHealth({
      spend: c.spend,
      conversions: c.conversions,
      cpa: c.cpa,
      frequency: c.frequency || 0,
      ctr: c.ctr || 0,
      cpm: c.cpm || 0,
      currency: c.adAccount.currency,
    });

    scoredMap.set(rawId, {
      id: c.id,
      name: c.name,
      adAccountName: c.adAccount.name,
      staffName: detectStaffTag(c.name, staffProfiles),
      branch: detectBranchCode(c.name),
      spend: c.spend,
      messagingConversations: c.messagingConversations || 0,
      conversions: c.conversions,
      cpa: c.cpa,
      frequency: c.frequency || 0,
      ctr: c.ctr || 0,
      cpm: c.cpm || 0,
      score: evalRes.score,
      grade: evalRes.grade,
      gradeLabel: evalRes.gradeLabel,
      actionHint: evalRes.actionHint,
      reasons: evalRes.reasons,
    });
  }

  const campaignHealthList = Array.from(scoredMap.values()).sort((a, b) => a.score - b.score);
  const fatiguedCampaigns = campaignHealthList.filter((c) => c.frequency >= 2.2);

  return {
    totalAccounts: accounts.length,
    staffList: staffProfiles.map((s) => s.label),
    unhealthyAccounts: Array.from(unhealthyMap.values()),
    fatiguedCampaigns,
    campaignHealthList,
  };
}
