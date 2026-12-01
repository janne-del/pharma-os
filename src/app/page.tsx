import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth";
import { hasPerm } from "@/lib/permissions";

export const dynamic = "force-dynamic";
export default async function Root() {
  const cur = await getCurrentUser();
  if (!cur) redirect("/login");
  redirect(hasPerm(cur.user.permissions, "dashboard.view") ? "/dashboard" : hasPerm(cur.user.permissions, "sales.create") ? "/pos" : "/profile");
}
