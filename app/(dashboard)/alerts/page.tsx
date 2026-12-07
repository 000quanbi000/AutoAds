import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import AlertsClient from "@/components/alerts/alerts-client";
import HealthMonitorPanel from "@/components/alerts/health-monitor-panel";

export default async function AlertsPage() {
  const session = await auth();
  if (!session) {
    redirect("/login");
  }

  const alerts = await db.systemAlert.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  const serializedAlerts = alerts.map((a) => ({
    ...a,
    createdAt: a.createdAt.toISOString(),
  }));

  return (
    <div>
      <HealthMonitorPanel />
      <AlertsClient initialAlerts={serializedAlerts} />
    </div>
  );
}
