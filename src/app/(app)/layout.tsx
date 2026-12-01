import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { prisma } from "@/lib/db";
import { Shell } from "@/components/shell/shell";
import { ForceChangePassword } from "@/components/shell/force-password";
import type { Locale } from "@/i18n";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const cur = await getCurrentUser();
  if (!cur) redirect("/login");
  const s = await getSettings();
  const branches = await prisma.branch.findMany({ where: { isActive: true, ...(cur.user.allBranches ? {} : { id: { in: [...cur.user.branchIds, cur.session.branchId ?? ""] } }) }, select: { id: true, name: true, nameAr: true } });
  const props = {
    locale: (cur.user.locale === "en" ? "en" : "ar") as Locale,
    user: cur.user,
    branchId: cur.session.branchId ?? "",
    dateFormat: s.general.dateFormat,
    multiBranch: s.general.multiBranch,
    customersEnabled: s.general.customersEnabled,
    pharmacyName: cur.user.locale === "en" ? s.general.pharmacyName : s.general.pharmacyNameAr || s.general.pharmacyName,
  };
  if (cur.user.mustChangePassword) return <ForceChangePassword {...props} />;
  return <Shell {...props} branches={branches}>{children}</Shell>;
}
