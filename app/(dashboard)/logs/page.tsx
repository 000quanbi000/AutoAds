import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import LogsClient from "@/components/logs/logs-client";

export default async function LogsPage() {
  const session = await auth();
  if (!session) {
    redirect("/login");
  }

  const [logs, alerts] = await Promise.all([
    db.systemLog.findMany({
      orderBy: { time: "desc" },
      take: 50,
    }),
    db.systemAlert.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);

  // Serialize dates
  const serializedLogs = logs.map((l) => ({
    ...l,
    time: l.time.toISOString(),
    createdAt: l.createdAt.toISOString(),
  }));

  const serializedAlerts = alerts.map((a) => ({
    ...a,
    createdAt: a.createdAt.toISOString(),
  }));

  return (
    <LogsClient
      initialLogs={serializedLogs}
      initialAlerts={serializedAlerts}
    />
  );
}
