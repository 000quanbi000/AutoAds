import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import LauncherClient from "@/components/launcher/launcher-client";

export default async function LauncherPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }
  if (session.user.role === "VIEWER") {
    redirect("/dashboard");
  }

  return <LauncherClient />;
}
