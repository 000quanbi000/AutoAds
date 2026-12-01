import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import SchedulesClient from "@/components/schedules/schedules-client";

export default async function SchedulesPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  return <SchedulesClient />;
}
