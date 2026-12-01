"use client";
import { useApp } from "@/lib/client/app-context";
import { DataTable, StatusBadge, type Column } from "@/components/ui";

export type ReportCol = { key: string; label: string; type: string; total?: boolean };
export type ReportData = { key: string; columns: ReportCol[]; rows: Record<string, unknown>[]; totals: Record<string, string | number>; range: { from: string; to: string } };

export function useCell() {
  const { t, money, num, date, dateTime } = useApp();
  return (c: ReportCol, v: unknown) => {
    if (v === null || v === undefined || v === "") return "—";
    switch (c.type) {
      case "money": return money(v, false);
      case "int": return num(v);
      case "percent": return `${v}%`;
      case "date": return date(v, true);
      case "datetime": return dateTime(v);
      case "status": return t(`status.${v}`) === `status.${v}` ? t(`movement.${v}`) === `movement.${v}` ? String(v) : t(`movement.${v}`) : t(`status.${v}`);
      default: return typeof v === "string" && v.startsWith("fin.") ? t(v) : String(v);
    }
  };
}

export function ReportTable({ data, loading }: { data: ReportData | null; loading?: boolean }) {
  const { t } = useApp();
  const cell = useCell();
  const cols: Column<Record<string, unknown>>[] = (data?.columns ?? []).map((c) => ({
    key: c.key, header: t(c.label), align: ["money", "int", "percent"].includes(c.type) ? "end" : "start",
    render: (r) => (c.type === "status" && typeof r[c.key] === "string" && ["ACTIVE", "EXPIRED", "QUARANTINED", "DAMAGED", "RECALLED", "PENDING_APPROVAL", "APPROVED", "SENT", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED", "DRAFT", "PRESENT", "LATE", "ABSENT", "ON_LEAVE", "PAID", "REJECTED", "OPEN", "CLOSED", "REVIEWED", "SCHEDULED", "COMPLETED", "HALF_DAY"].includes(r[c.key] as string) ? <StatusBadge status={r[c.key] as string} /> : <span className={["money", "int", "percent"].includes(c.type) ? "tabular-nums" : ""}>{cell(c, r[c.key])}</span>),
  }));
  const footer = data && Object.keys(data.totals).length > 0 ? (
    <tr>{data.columns.map((c, i) => <td key={c.key} className={`px-4 py-2.5 ${["money", "int"].includes(c.type) ? "text-end tabular-nums" : ""}`}>{c.key in data.totals ? cell(c, data.totals[c.key]) : i === 0 ? t("col.total") : ""}</td>)}</tr>
  ) : undefined;
  return <DataTable columns={cols} rows={data?.rows} loading={loading} dense footer={footer} rowKey={(_, i) => String(i)} />;
}
