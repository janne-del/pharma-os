import { notFound } from "next/navigation";
import { getSale } from "@/server/services/sales";
import { hasPerm } from "@/lib/permissions";
import { printContext, PrintPage } from "../../print-kit";

export default async function InvoicePrint({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ format?: string }> }) {
  const c = await printContext(["sales.print", "sales.view"]);
  const { id } = await params;
  const { format } = await searchParams;
  const s = await getSale(id);
  if (!s || (s.cashierId !== c.user.id && !hasPerm(c.user.permissions, "sales.view_all"))) notFound();
  const { t, money, num, dateTime, date, settings } = c;
  const a4 = format === "a4";
  const nm = (m: { name: string; nameAr: string | null }) => (c.locale === "ar" ? m.nameAr || m.name : m.name);
  return (
    <PrintPage locale={c.locale} title={s.invoiceNumber} width={a4 ? "a4" : (String(settings.pos.receiptWidthMm) as "80" | "58")}>
      <div className={a4 ? "" : "font-mono"}>
        <div className="mb-2 text-center">
          <p className={a4 ? "text-xl font-bold" : "text-sm font-bold"}>{c.pharmacy}</p>
          {settings.general.address && <p>{settings.general.address}</p>}
          {settings.general.phone && <p dir="ltr">{settings.general.phone}</p>}
          {settings.general.taxNumber && <p>{t("print.tax_no")}: {settings.general.taxNumber}</p>}
        </div>
        <div className="mb-2 border-y border-dashed border-black py-1">
          <p>{t("col.invoice")}: <b dir="ltr">{s.invoiceNumber}</b></p>
          <p>{t("col.date")}: {dateTime(s.createdAt)}</p>
          <p>{t("col.cashier")}: {s.cashier.displayName}</p>
          {s.customer && <p>{t("pos.customer")}: {s.customer.name}{s.customer.phone ? ` · ${s.customer.phone}` : ""}</p>}
          {s.status !== "COMPLETED" && <p className="font-bold">{t(`status.${s.status}`)}</p>}
        </div>
        <table className="w-full">
          <thead><tr className="border-b border-black"><th className="text-start">{t("col.medicine")}</th><th className="text-end">{t("col.quantity")}</th><th className="text-end">{t("col.price")}</th><th className="text-end">{t("col.total")}</th></tr></thead>
          <tbody>
            {s.items.map((i) => (
              <tr key={i.id} className="align-top">
                <td className="py-0.5">{nm(i.medicine)}{a4 && <span className="block text-[10px] text-gray-600" dir="ltr">{i.batch.batchNumber} · {date(i.batch.expiryDate, true)}</span>}{Number(i.discount) > 0 && <span className="block text-[10px]">- {money(i.discount, false)}</span>}</td>
                <td className="text-end">{num(i.quantity)}</td>
                <td className="text-end">{money(i.unitPrice, false)}</td>
                <td className="text-end">{money(i.lineTotal, false)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-2 space-y-0.5 border-t border-dashed border-black pt-1">
          <p className="flex justify-between"><span>{t("pos.subtotal")}</span><span>{money(s.subtotal)}</span></p>
          {Number(s.discountTotal) > 0 && <p className="flex justify-between"><span>{t("pos.discount")}</span><span>- {money(s.discountTotal)}</span></p>}
          <p className={`flex justify-between font-bold ${a4 ? "text-base" : "text-sm"}`}><span>{t("pos.total")}</span><span>{money(s.total)}</span></p>
          {Number(s.taxTotal) > 0 && <p className="flex justify-between text-[10px]"><span>{t("print.tax_included")}</span><span>{money(s.taxTotal)}</span></p>}
          {s.payments.map((p) => <p key={p.id} className="flex justify-between"><span>{t(`status.${p.method}`)}</span><span>{money(p.amount)}</span></p>)}
          {Number(s.changeDue) > 0 && <p className="flex justify-between"><span>{t("pos.change_due")}</span><span>{money(s.changeDue)}</span></p>}
        </div>
        <div className="mt-3 text-center">
          {settings.pos.receiptFooter && <p>{settings.pos.receiptFooter}</p>}
          <p className="mt-1">{t("print.thank_you")}</p>
        </div>
      </div>
    </PrintPage>
  );
}
