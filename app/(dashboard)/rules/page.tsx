import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import RulesClient from "@/components/rules/rules-client";

export default async function RulesPage() {
  const session = await auth();
  if (!session) {
    redirect("/login");
  }

  const rules = await db.automationRule.findMany({
    include: {
      campaignRules: {
        include: {
          campaign: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  // Serialize dates for Client Component
  const serializedRules = rules.map((r) => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    campaignRules: r.campaignRules.map((cr) => ({
      ...cr,
      campaign: {
        ...cr.campaign,
        createdAt: cr.campaign.createdAt.toISOString(),
        updatedAt: cr.campaign.updatedAt.toISOString(),
      },
    })),
  }));

  return (
    <RulesClient
      initialRules={serializedRules}
      userRole={session.user?.role || "VIEWER"}
    />
  );
}
