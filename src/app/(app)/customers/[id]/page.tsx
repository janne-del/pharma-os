"use client";
import { useState } from "react";
import { useParams } from "next/navigation";
import { Pencil } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { Button, Card, CardHeader, CardBody, PageHeader, KV, DataTable, StatusBadge, Skeleton, Stat } from "@/components/ui";
import { CustomerForm } from "@/components/forms/customer-form";
import { SaleDrawer } from "@/components/forms/sale-drawer";

type C = { id: string; name: string; phone: string | null; email: string | null; notes: string | null; createdAt: string; sales: { id: string; invoiceNumber: string; createdAt: string; total: string; status: string; returns: { number: string; refundAmount: string }[] }[] };

export default function CustomerDetail() {
  const { id } = useParams<{ id: string }>();
  const { t, money, dateTime, date, num, can } = useApp();
  const { data: c, reload } = useApi<C>(`/api/customers/${id}`);
  const [edit, setEdit] = useState(false);
  const [sale, setSale] = useState<string | null>(null);
  if (!c) return <Skeleton className="h-64" />;
  const total = c.sales.filter((s) => s.status !== "VOIDED").reduce((a, s) => a + Number(s.total), 0);
  const refunds = c.sales.flatMap((s) => s.returns).reduce((a, r) => a + Number(r.refundAmount), 0);
  return (
    <div>
      <PageHeader title={c.name} actions={can("customers.edit") && <Button icon={<Pencil className="h-4 w-4" />} onClick={() => setEdit(true)}>{t("common.edit")}</Button>} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={t("customers.invoices")} value={num(c.sales.length)} />
        <Stat label={t("customers.total_spent")} value={money(total)} tone="blue" />
        <Stat label={t("fin.refunds")} value={money(refunds)} tone="amber" />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card><CardHeader title={t("customers.contact")} /><CardBody><KV cols={1} items={[[t("col.phone"), <span key="p" dir="ltr">{c.phone ?? "—"}</span>], [t("col.email"), c.email], [t("col.notes"), c.notes], [t("col.created"), date(c.createdAt)]]} /></CardBody></Card>
        <Card className="lg:col-span-2">
          <CardHeader title={t("customers.purchase_history")} />
          <DataTable dense rows={c.sales} onRowClick={(r) => setSale(r.id)} columns={[
            { key: "invoiceNumber", header: t("col.invoice"), render: (r) => <span className="font-mono text-xs">{r.invoiceNumber}</span> },
            { key: "createdAt", header: t("col.date"), render: (r) => dateTime(r.createdAt) },
            { key: "status", header: t("col.status"), render: (r) => <StatusBadge status={r.status} /> },
            { key: "total", header: t("col.total"), align: "end", render: (r) => money(r.total) },
          ]} />
        </Card>
      </div>
      {edit && <CustomerForm initial={c} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); reload(); }} />}
      {sale && <SaleDrawer id={sale} onClose={() => setSale(null)} onChanged={reload} />}
    </div>
  );
}
