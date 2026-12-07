import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import CampaignsClient from "@/components/campaigns/campaigns-client";
import { getStaffProfileTags } from "@/lib/health-snapshot";
import { detectStaffTag, evaluateCampaignHealth } from "@/lib/campaign-health";

export default async function CampaignsPage() {
  const session = await auth();
  if (!session) {
    redirect("/login");
  }

  const isAdmin = session.user.role === "ADMIN";
  const ownerWhere = isAdmin ? {} : { ownerId: session.user.id };
  const campWhere = isAdmin ? {} : { adAccount: { ownerId: session.user.id } };

  const [campaigns, adAccounts, rules, staffProfiles] = await Promise.all([
    db.campaign.findMany({
      where: campWhere,
      include: {
        adAccount: {
          select: {
            id: true,
            name: true,
            currency: true,
          },
        },
        campaignRules: {
          include: {
            rule: true,
          },
        },
      },
      orderBy: { spend: "desc" },
    }),
    db.adAccount.findMany({
      where: ownerWhere,
      select: {
        id: true,
        name: true,
      },
      orderBy: { name: "asc" },
    }),
    db.automationRule.findMany({
      where: ownerWhere,
      orderBy: { name: "asc" },
    }),
    getStaffProfileTags(isAdmin ? undefined : session.user.id),
  ]);

  const serializedCampaigns = campaigns.map((c) => {
    const health = evaluateCampaignHealth({
      spend: c.spend,
      conversions: c.conversions,
      cpa: c.cpa,
      frequency: c.frequency || 0,
      ctr: c.ctr || 0,
      cpm: c.cpm || 0,
      currency: c.adAccount.currency,
    });
    return {
      ...c,
      staffName: detectStaffTag(c.name, staffProfiles),
      healthGrade: health.grade,
      healthScore: health.score,
      healthHint: health.reasons.join(" · "),
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
      campaignRules: c.campaignRules.map((cr) => ({
        ...cr,
        rule: {
          ...cr.rule,
          createdAt: cr.rule.createdAt.toISOString(),
          updatedAt: cr.rule.updatedAt.toISOString(),
        },
      })),
    };
  });

  const serializedRules = rules.map((r) => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));

  return (
    <CampaignsClient
      initialCampaigns={serializedCampaigns}
      adAccounts={adAccounts}
      allRules={serializedRules}
      staffOptions={staffProfiles.map((s) => s.label)}
      userRole={session.user.role}
    />
  );
}
