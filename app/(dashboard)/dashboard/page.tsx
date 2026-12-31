import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import DashboardClient from "@/components/dashboard/dashboard-client";
import { getSnapshotAnalytics } from "@/lib/snapshots";
import { getAppSettings } from "@/lib/app-settings";

export default async function DashboardPage() {
  const session = await auth();
  if (!session) {
    redirect("/login");
  }

  const isAdmin = session.user.role === "ADMIN";
  const ownerWhere = isAdmin ? {} : { ownerId: session.user.id };
  const campWhere = isAdmin ? {} : { adAccount: { ownerId: session.user.id } };

  const [rawAdAccounts, campaigns, schedules, alerts, logs, rules, initialAnalytics, appSettings] =
    await Promise.all([
      db.adAccount.findMany({
        where: ownerWhere,
        select: {
          id: true,
          name: true,
          status: true,
          balance: true,
          currency: true,
          fbAccountId: true,
          accessToken: true,
        },
        orderBy: { name: "asc" },
      }),
      db.campaign.findMany({
        where: campWhere,
        include: {
          adAccount: {
            select: {
              id: true,
              name: true,
              status: true,
              balance: true,
              currency: true,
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
      db.systemSchedule.findMany({
        where: ownerWhere,
        orderBy: { time: "asc" },
      }),
      db.systemAlert.findMany({
        where: ownerWhere,
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
      db.systemLog.findMany({
        where: ownerWhere,
        orderBy: { time: "desc" },
        take: 10,
      }),
      db.automationRule.findMany({
        where: ownerWhere,
        orderBy: { name: "asc" },
      }),
      getSnapshotAnalytics("24h"),
      getAppSettings(),
    ]);

  const adAccounts = rawAdAccounts.map(({ accessToken, ...rest }) => ({
    ...rest,
    hasToken: Boolean(accessToken),
  }));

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

  const serializedSchedules = schedules.map((s) => ({
    ...s,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
  }));

  const serializedAlerts = alerts.map((a) => ({
    ...a,
    createdAt: a.createdAt.toISOString(),
  }));

  const serializedLogs = logs.map((l) => ({
    ...l,
    time: l.time.toISOString(),
    createdAt: l.createdAt.toISOString(),
  }));

  const serializedRules = rules.map((r) => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));

  return (
    <DashboardClient
      initialAdAccounts={adAccounts}
      initialCampaigns={serializedCampaigns}
      initialSchedules={serializedSchedules}
      initialAlerts={serializedAlerts}
      initialLogs={serializedLogs}
      allRules={serializedRules}
      initialAnalytics={initialAnalytics}
      isLiveMode={process.env.FACEBOOK_MODE === "live"}
      userRole={session.user?.role || "VIEWER"}
      usdToVndRate={appSettings.usdToVndRate}
    />
  );
}
