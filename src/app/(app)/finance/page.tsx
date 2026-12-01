"use client";
import { useState } from "react";
import Link from "next/link";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { qs } from "@/lib/client/api";
import { Card, CardHeader, CardBody, PageHeader, Stat, DateRangeFilter, presetRange, Skeleton, ErrorState, Alert, type Range } from "@/components/ui";
import { DonutChart } from "@/components/ui/charts";

type F = { summary: Record<string, string> | null; methods: { method: string; type: string; _sum: { amount: string | null } }[]; cashTypes: { type: string; _sum: { amount: string | null } }[]; supplierPayments: string; supplierOutstanding: string };

export default function FinancePage() {
  const { t, money, can } = useApp();
  const [range, setRange] = useState<Range>(presetRange("this_month"));
  const { data, loading, error, reload } = useApi<F>(`/api/finance/summary${qs({ from: range.from, to: range.to })}`);
  const s = data?.summary;
  const byMethod = new Map<string, number>();
  data?.methods.forEach((m) => byMethod.set(m.method, (byMethod.get(m.method) ?? 0) + Number(m._sum.amount ?? 0)));
  const lines: [string, string, string?][] = s ? [
    ["fin.gross_sales", s.gross_sales], ["fin.discounts", `-${s.discounts}`, "text-red-700"], ["fin.refunds", `-${s.refunds}`, "text-red-700"], ["fin.net_sales", s.net_sales, "font-semibold"],
    ["fin.cogs", `-${s.cogs}`, "text-red-700"], ["fin.gross_profit", s.gross_profit, "font-semibold text-emerald-800"], ["fin.expenses", `-${s.expenses}`, "text-red-700"], ["fin.payroll", `-${s.payroll}`, "text-red-700"], ["fin.net_operating", s.net_operating, "font-bold"],
  ] : [];
  return (
    <div>
      <PageHeader title={t("nav.finance")} subtitle={t("finance.subtitle")} actions={<DateRangeFilter value={range} onChange={setRange} presets={["today", "7d", "this_month", "last_month", "90d", "this_year"]} />} />
      {error && <Card><ErrorState error={error} onRetry={reload} /></Card>}
      {loading && !data && <Skeleton className="h-64" />}
      {data && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {s && <Stat label={t("fin.net_sales")} value={money(s.net_sales)} />}
            {s && <Stat label={t("fin.gross_profit")} value={money(s.gross_profit)} sub={`${t("fin.gross_margin")}: ${s.gross_margin}%`} tone="blue" />}
            <Stat label={t("dashboard.supplier_outstanding")} value={money(data.supplierOutstanding)} tone="amber" />
            <Stat label={t("finance.supplier_payments")} value={money(-Number(data.supplierPayments))} tone="gray" />
          </div>
          <div className="grid gap-6 xl:grid-cols-3">
            {s ? (
              <Card className="xl:col-span-2">
                <CardHeader title={t("finance.income_statement")} subtitle={t("finance.statement_hint")} />
                <CardBody>
                  <table className="w-full text-sm"><tbody className="divide-y divide-ink-100">
                    {lines.map(([k, v, cls]) => <tr key={k}><td className={`py-2 ${cls ?? ""}`}>{t(k)}</td><td className={`py-2 text-end tabular-nums ${cls ?? ""}`}>{money(v)}</td></tr>)}
                  </tbody></table>
                  <p className="mt-3 text-xs text-ink-500">{t("finance.definitions")}</p>
                  <p className="mt-1 text-xs text-ink-500">{t("finance.tax_included", { amount: money(s.tax_included) })}</p>
                </CardBody>
              </Card>
            ) : <Alert tone="blue">{t("finance.no_profit_access")}</Alert>}
            <Card>
              <CardHeader title={t("dashboard.by_payment")} />
              <CardBody><DonutChart data={[...byMethod].map(([m, v]) => ({ name: t(`status.${m}`), value: v }))} height={170} /></CardBody>
            </Card>
          </div>
          <Card>
            <CardHeader title={t("finance.cash_movements")} actions={can("cash.view") && <Link className="text-xs font-medium text-brand-700 hover:underline" href="/cash-registers">{t("nav.cash")}</Link>} />
            <CardBody>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {data.cashTypes.map((c) => <div key={c.type} className="rounded-lg bg-ink-50 p-3"><p className="text-xs text-ink-500">{t(`cashtxn.${c.type}`)}</p><p className={`mt-1 font-semibold tabular-nums ${Number(c._sum.amount) < 0 ? "text-red-700" : ""}`}>{money(c._sum.amount)}</p></div>)}
                {!data.cashTypes.length && <p className="text-sm text-ink-400">{t("common.no_data")}</p>}
              </div>
            </CardBody>
          </Card>
          <div className="flex flex-wrap gap-2 text-sm">
            {can("reports.view") && ["financial_summary", "cash_flow", "payment_methods", "cash_closings", "expenses", "supplier_balances"].map((r) => <Link key={r} href={`/reports?r=${r}`} className="rounded-lg border border-ink-200 bg-white px-3 py-1.5 hover:bg-ink-50">{t(`report.${r}`)}</Link>)}
          </div>
        </div>
      )}
    </div>
  );
}
