import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { hasPerm } from "@/lib/permissions";
import { translator, type Locale } from "@/i18n";
import { formatDate, formatDateTime, formatMoney, formatNumber } from "@/lib/client/format";
import { AutoPrint } from "./auto-print";

/** Server-side context for print pages: authenticated user + permission check + formatters. */
export async function printContext(perm: string | string[]) {
  const cur = await getCurrentUser();
  if (!cur) redirect("/login");
  if (!hasPerm(cur.user.permissions, perm)) redirect("/");
  const s = await getSettings();
  const locale = (cur.user.locale === "en" ? "en" : "ar") as Locale;
  const t = translator(locale);
  return {
    user: cur.user, settings: s, locale, t,
    money: (v: unknown, c = true) => formatMoney(v, locale, c),
    num: (v: unknown) => formatNumber(v, locale),
    date: (v: unknown, d = false) => formatDate(v, s.general.dateFormat, d),
    dateTime: (v: unknown) => formatDateTime(v, s.general.dateFormat),
    pharmacy: locale === "ar" ? s.general.pharmacyNameAr || s.general.pharmacyName : s.general.pharmacyName,
  };
}

export function PrintPage({ locale, title, children, width = "a4" }: { locale: Locale; title: string; children: React.ReactNode; width?: "a4" | "80" | "58" }) {
  const w = width === "a4" ? "max-w-[210mm]" : width === "80" ? "max-w-[80mm]" : "max-w-[58mm]";
  return (
    <div dir={locale === "ar" ? "rtl" : "ltr"} className="min-h-screen bg-white text-black">
      <title>{title}</title>
      <div className={`mx-auto ${w} p-4 print:p-0 ${width === "a4" ? "text-[12px]" : "text-[11px]"}`}>{children}</div>
      <AutoPrint />
      {width !== "a4" && <style>{`@page { size: ${width}mm auto; margin: 2mm; }`}</style>}
    </div>
  );
}

export function PrintHeader({ pharmacy, settings, title, subtitle }: { pharmacy: string; settings: Awaited<ReturnType<typeof getSettings>>; title: string; subtitle?: string }) {
  return (
    <div className="mb-4 flex items-start justify-between border-b-2 border-black pb-3">
      <div>
        <p className="text-lg font-bold">{pharmacy}</p>
        {settings.general.address && <p>{settings.general.address}</p>}
        {settings.general.phone && <p dir="ltr">{settings.general.phone}</p>}
        {settings.general.taxNumber && <p>Tax #: {settings.general.taxNumber}</p>}
      </div>
      <div className="text-end"><p className="text-base font-bold">{title}</p>{subtitle && <p>{subtitle}</p>}</div>
    </div>
  );
}

export function Table({ head, rows, foot }: { head: React.ReactNode[]; rows: React.ReactNode[][]; foot?: React.ReactNode[] }) {
  return (
    <table className="w-full border-collapse">
      <thead><tr>{head.map((h, i) => <th key={i} className="border-b border-black px-1 py-1 text-start font-semibold">{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-gray-300">{r.map((c, j) => <td key={j} className="px-1 py-1 align-top">{c}</td>)}</tr>)}</tbody>
      {foot && <tfoot><tr className="border-t-2 border-black font-bold">{foot.map((c, j) => <td key={j} className="px-1 py-1">{c}</td>)}</tr></tfoot>}
    </table>
  );
}
