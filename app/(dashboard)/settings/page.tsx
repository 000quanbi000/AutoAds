import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import SettingsClient from "@/components/settings/settings-client";
import { db } from "@/lib/db";
import { getAppSettings } from "@/lib/app-settings";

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
    appSettings,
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
        tokenExpiresAt: true,
      },
    }),
    getAppSettings(),
  ]);

  const connectedAccounts = rawAccounts.map(({ accessToken, tokenExpiresAt, ...rest }) => ({
    ...rest,
    hasToken: Boolean(accessToken),
    tokenExpiresAt: tokenExpiresAt ? tokenExpiresAt.toISOString() : null,
  }));

  let alertRecipients: Array<{ id: string; email: string; name: string | null; enabled: boolean }> = [];
  try {
    alertRecipients = await db.alertRecipient.findMany({
      where: ownerWhere,
      orderBy: { createdAt: "asc" },
      select: { id: true, email: true, name: true, enabled: true },
    });
  } catch {
    alertRecipients = [];
  }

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
      monitorConfig={{
        highCpaVnd: appSettings.highCpaVnd,
        noPurchaseSpendVnd: appSettings.noPurchaseSpendVnd,
        alertEmailTo:
          process.env.ALERT_EMAIL_TO ||
          process.env.ALLOWED_ADMIN_EMAIL ||
          "kyquan1506@gmail.com",
        hasResendKey: Boolean(process.env.RESEND_API_KEY),
        hasGmailSmtp: Boolean(process.env.GMAIL_APP_PASSWORD),
        hasCronSecret: Boolean(process.env.CRON_SECRET),
        isSandboxSender:
          !process.env.ALERT_EMAIL_FROM || process.env.ALERT_EMAIL_FROM.includes("resend.dev"),
        initialRecipients: alertRecipients,
      }}
    />
  );
}
