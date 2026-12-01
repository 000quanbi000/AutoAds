import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import SettingsClient from "@/components/settings/settings-client";
import { db } from "@/lib/db";

export default async function SettingsPage() {
  const session = await auth();
  if (!session?.user || (session.user.role !== "ADMIN" && session.user.role !== "USER")) {
    redirect("/403");
  }

  const isAdmin = session.user.role === "ADMIN";
  const ownerWhere = isAdmin ? {} : { ownerId: session.user.id };

  const [
    adAccountsCount,
    campaignsCount,
    rulesCount,
    schedulesCount,
    alertsCount,
    logsCount,
    rawAccounts,
  ] = await Promise.all([
    db.adAccount.count({ where: ownerWhere }),
    db.campaign.count({ where: isAdmin ? {} : { adAccount: { ownerId: session.user.id } } }),
    db.automationRule.count({ where: ownerWhere }),
    db.systemSchedule.count({ where: ownerWhere }),
    db.systemAlert.count({ where: ownerWhere }),
    db.systemLog.count({ where: ownerWhere }),
    db.adAccount.findMany({
      where: ownerWhere,
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        fbAccountId: true,
        status: true,
        currency: true,
        balance: true,
        accessToken: true,
      },
    }),
  ]);

  const connectedAccounts = rawAccounts.map(({ accessToken, ...rest }) => ({
    ...rest,
    hasToken: Boolean(accessToken),
  }));

  return (
    <SettingsClient
      isAdmin={isAdmin}
      stats={{
        adAccountsCount,
        campaignsCount,
        rulesCount,
        schedulesCount,
        alertsCount,
        logsCount,
      }}
      fbConfig={{
        isLiveMode: process.env.FACEBOOK_MODE === "live",
        hasOAuthApp: Boolean(process.env.FACEBOOK_APP_ID && process.env.FACEBOOK_APP_SECRET),
        connectedAccounts,
      }}
    />
  );
}
