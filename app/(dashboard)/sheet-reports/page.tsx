import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import SheetReportsClient from "@/components/sheet-reports/sheet-reports-client";

export default async function SheetReportsPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }
  if (session.user.role === "VIEWER") {
    redirect("/reports");
  }

  return <SheetReportsClient />;
}
