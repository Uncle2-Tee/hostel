import { redirect } from "next/navigation";

export default function AdminEntryPage() {
  redirect("/login?next=%2Fdashboard");
}
