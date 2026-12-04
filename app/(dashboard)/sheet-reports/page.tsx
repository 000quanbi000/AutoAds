import { redirect } from "next/navigation";

export default function SheetReportsRedirectPage() {
  redirect("/reports?tab=hourly");
}
