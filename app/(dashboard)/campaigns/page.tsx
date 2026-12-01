import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import CampaignsClient from "@/components/campaigns/campaigns-client";

export default async function CampaignsPage() {
  const session = await auth();
  if (!session) {
    redirect("/login");
  }

  const isAdmin = session.user.role === "ADMIN";
  const ownerWhere = isAdmin ? {} : { ownerId: session.user.id };
  const campWhere = isAdmin ? {} : { adAccount: { ownerId: session.user.id } };

  const [campaigns, adAccounts, rules] = await Promise.all([
    db.campaign.findMany({
      where: campWhere,
      include: {
        adAccount: {
          select: {
            id: true,
            name: true,
          },
        },
        campaignRules: {
          include: {
            rule: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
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
  ]);

  // Serialize dates
  const serializedCampaigns = campaigns.map((c) => ({
    ...c,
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
  }));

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
      userRole={session.user?.role || "VIEWER"}
    />
  );
}
