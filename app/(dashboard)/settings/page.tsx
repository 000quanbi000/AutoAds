import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import SettingsClient from "@/components/settings/settings-client";
import { db } from "@/lib/db";

export default async function SettingsPage() {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    redirect("/403");
  }

  const [
    adAccountsCount,
    campaignsCount,
    rulesCount,
    schedulesCount,
    alertsCount,
    logsCount,
    rawAccounts,
  ] = await Promise.all([
    db.adAccount.count(),
    db.campaign.count(),
    db.automationRule.count(),
    db.systemSchedule.count(),
    db.systemAlert.count(),
    db.systemLog.count(),
    db.adAccount.findMany({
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
