import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import BudgetsClient from "@/components/budgets/budgets-client";

export default async function BudgetsPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  return <BudgetsClient />;
}
