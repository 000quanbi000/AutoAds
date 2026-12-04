import { Suspense } from "react";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import ReportsHub from "@/components/reports/reports-hub";

export default async function ReportsPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  return (
    <Suspense fallback={null}>
      <ReportsHub />
    </Suspense>
  );
}
