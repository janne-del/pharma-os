"use client";
import { useState } from "react";
import Link from "next/link";
import { Banknote, Boxes, CalendarClock, CreditCard, PackageX, Receipt, TrendingUp, Wallet, AlertTriangle, Clock, Landmark, Undo2 } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { qs } from "@/lib/client/api";
import { Card, CardHeader, CardBody, PageHeader, Stat, DateRangeFilter, presetRange, Skeleton, ErrorState, Badge, type Range } from "@/components/ui";
import { TrendChart, BarsChart, DonutChart } from "@/components/ui/charts";

type Dash = {
  sales?: { today: string; yesterday: string; week: string; month: string; period: string; invoices: number; avgInvoice: string; growth: string | null; refunds: string; refundCount: number };
  salesTrend?: { day: string; sales: number; invoices: number; profit: number }[];
  byPayment?: { method: string; amount: number }[];
  topMedicines?: { name: string; qty: number; amount: number }[];
  byCategory?: { name: string; nameAr: string; amount: number }[];
  profit?: Record<string, string>;
  monthlyExpenses?: { month: string; amount: number }[];
  inventory?: { products: number; units: number; value: string | null; lowStock: number; outOfStock: number; expiringBatches: number; expiredBatches: number; expiredUnits: number; damagedUnits: number; quarantinedUnits: number };
  employees?: { active: number; onShift: number; absentToday: number; attendance: Record<string, number>; upcoming: { id: string; employee: string; template: string | null; templateAr: string | null; startAt: string; endAt: string }[] };
  finance?: { cashBalance: string; todayCashSales: string; todayElectronic: string; expenses: string; supplierOutstanding: string; openSessions: number; pendingReview: number };
  recent?: { id: string; action: string; description: string | null; createdAt: string; user: { displayName: string } | null }[];
  pending: Record<string, number>;
};

const PENDING_LINKS: Record<string, string> = { adjustments: "/stock-adjustments?status=PENDING", purchaseOrders: "/purchase-orders?status=PENDING_APPROVAL", expenses: "/expenses?status=PENDING_APPROVAL", payroll: "/payroll?status=PENDING_APPROVAL", attendance: "/attendance?tab=corrections", cash: "/cash-registers?tab=sessions&status=CLOSED" };

export default function DashboardPage() {
  const { t, money, num, dateTime, locale, can } = useApp();
  const [range, setRange] = useState<Range>(presetRange("30d"));
  const { data, loading, error, reload } = useApi<Dash>(`/api/dashboard${qs({ from: range.from, to: range.to })}`);
  const d = data;
  const shortDay = (s: string) => s.slice(5).split("-").reverse().join("/");
  const pendingTotal = d ? Object.values(d.pending).reduce((a, b) => a + b, 0) : 0;

  return (
    <div>
      <PageHeader title={t("nav.dashboard")} subtitle={t("dashboard.subtitle")} actions={<DateRangeFilter value={range} onChange={setRange} />} />
      {error && <Card><ErrorState error={error} onRetry={reload} /></Card>}
      {loading && !d && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
      )}
      {d && (
        <div className="space-y-6">
          {pendingTotal > 0 && (
            <Card className="border-amber-200 bg-amber-50/60 p-4">
              <div className="flex flex-wrap items-center gap-3">
                <AlertTriangle className="h-5 w-5 text-amber-600" />
                <span className="text-sm font-medium text-amber-900">{t("dashboard.pending_approvals")}</span>
                {Object.entries(d.pending).filter(([, v]) => v > 0).map(([k, v]) => (
                  <Link key={k} href={PENDING_LINKS[k]} className="rounded-full bg-white px-3 py-1 text-xs font-medium text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100">{t(`dashboard.pending_${k}`)}: {num(v)}</Link>
                ))}
              </div>
            </Card>
          )}

          {d.sales && (
            <section>
              <h2 className="mb-3 text-sm font-semibold text-ink-700">{t("dashboard.sales_summary")}</h2>
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <Stat label={t("dashboard.today_sales")} value={money(d.sales.today)} sub={`${t("dashboard.yesterday")}: ${money(d.sales.yesterday)}`} icon={<Receipt className="h-5 w-5" />} />
                <Stat label={t("dashboard.week_sales")} value={money(d.sales.week)} sub={`${t("dashboard.month")}: ${money(d.sales.month)}`} icon={<TrendingUp className="h-5 w-5" />} tone="blue" />
                <Stat label={t("dashboard.period_sales")} value={money(d.sales.period)} trend={d.sales.growth !== null ? { value: `${d.sales.growth}%`, positive: Number(d.sales.growth) >= 0 } : null} sub={t("dashboard.vs_previous")} icon={<Wallet className="h-5 w-5" />} tone="violet" />
                <Stat label={t("dashboard.invoices")} value={num(d.sales.invoices)} sub={`${t("dashboard.avg_invoice")}: ${money(d.sales.avgInvoice)}`} icon={<Receipt className="h-5 w-5" />} tone="gray" />
              </div>
            </section>
          )}

          {d.profit && (
            <section>
              <h2 className="mb-3 text-sm font-semibold text-ink-700">{t("dashboard.profit_summary")}</h2>
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <Stat label={t("fin.net_sales")} value={money(d.profit.net_sales)} sub={`${t("fin.discounts")}: ${money(d.profit.discounts)} · ${t("fin.refunds")}: ${money(d.profit.refunds)}`} />
                <Stat label={t("fin.cogs")} value={money(d.profit.cogs)} tone="gray" />
                <Stat label={t("fin.gross_profit")} value={money(d.profit.gross_profit)} sub={`${t("fin.gross_margin")}: ${d.profit.gross_margin}%`} tone="brand" />
                <Stat label={t("fin.net_operating")} value={money(d.profit.net_operating)} sub={t("dashboard.net_operating_hint")} tone={Number(d.profit.net_operating) >= 0 ? "brand" : "red"} />
              </div>
            </section>
          )}

          {d.salesTrend && (
            <div className="grid gap-6 xl:grid-cols-3">
              <Card className="xl:col-span-2">
                <CardHeader title={t("dashboard.sales_trend")} subtitle={t("dashboard.daily_net_sales")} />
                <CardBody>
                  <TrendChart data={d.salesTrend} x="day" xFmt={shortDay} series={[{ key: "sales", label: t("fin.net_sales") }, ...(d.profit ? [{ key: "profit", label: t("fin.gross_profit") }] : [])]} height={260} />
                </CardBody>
              </Card>
              <Card>
                <CardHeader title={t("dashboard.by_payment")} />
                <CardBody><DonutChart data={(d.byPayment ?? []).map((p) => ({ name: t(`status.${p.method}`), value: p.amount }))} height={180} /></CardBody>
              </Card>
            </div>
          )}

          {d.topMedicines && (
            <div className="grid gap-6 xl:grid-cols-2">
              <Card>
                <CardHeader title={t("dashboard.top_medicines")} subtitle={t("dashboard.by_units")} />
                <CardBody><BarsChart data={d.topMedicines} x="name" y="qty" label={t("col.units")} money={false} horizontal height={280} /></CardBody>
              </Card>
              <Card>
                <CardHeader title={t("dashboard.by_category")} />
                <CardBody><BarsChart data={(d.byCategory ?? []).map((c) => ({ ...c, label: locale === "ar" ? c.nameAr : c.name }))} x="label" y="amount" label={t("fin.net_sales")} height={280} /></CardBody>
              </Card>
            </div>
          )}

          {d.inventory && (
            <section>
              <h2 className="mb-3 text-sm font-semibold text-ink-700">{t("dashboard.inventory_overview")}</h2>
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <Stat label={t("dashboard.total_products")} value={num(d.inventory.products)} sub={`${t("dashboard.units_in_stock")}: ${num(d.inventory.units)}`} icon={<Boxes className="h-5 w-5" />} />
                {d.inventory.value !== null && <Stat label={t("dashboard.stock_value")} value={money(d.inventory.value)} sub={t("dashboard.at_cost")} icon={<Landmark className="h-5 w-5" />} tone="blue" />}
                <Link href="/inventory?filter=low"><Stat label={t("dashboard.low_stock")} value={num(d.inventory.lowStock)} sub={`${t("dashboard.out_of_stock")}: ${num(d.inventory.outOfStock)}`} icon={<PackageX className="h-5 w-5" />} tone="amber" /></Link>
                <Link href="/expiry"><Stat label={t("dashboard.expiring_batches")} value={num(d.inventory.expiringBatches)} sub={`${t("dashboard.expired")}: ${num(d.inventory.expiredBatches)} · ${t("dashboard.damaged_units")}: ${num(d.inventory.damagedUnits)}`} icon={<CalendarClock className="h-5 w-5" />} tone="red" /></Link>
              </div>
              <Card className="mt-4">
                <CardHeader title={t("dashboard.inventory_status")} subtitle={t("dashboard.units")} />
                <CardBody>
                  <BarsChart money={false} data={[
                    { k: t("dashboard.saleable"), v: d.inventory.units },
                    { k: t("dashboard.expired"), v: d.inventory.expiredUnits },
                    { k: t("status.QUARANTINED"), v: d.inventory.quarantinedUnits },
                    { k: t("status.DAMAGED"), v: d.inventory.damagedUnits },
                  ]} x="k" y="v" label={t("dashboard.units")} height={200} />
                </CardBody>
              </Card>
            </section>
          )}

          <div className="grid gap-6 xl:grid-cols-3">
            {d.finance && (
              <Card>
                <CardHeader title={t("dashboard.financial_overview")} />
                <CardBody className="space-y-3 text-sm">
                  {[
                    [t("dashboard.cash_balance"), money(d.finance.cashBalance), <Banknote key="i" className="h-4 w-4" />],
                    [t("dashboard.today_cash"), money(d.finance.todayCashSales), <Banknote key="i" className="h-4 w-4" />],
                    [t("dashboard.today_electronic"), money(d.finance.todayElectronic), <CreditCard key="i" className="h-4 w-4" />],
                    [t("dashboard.expenses_period"), money(d.finance.expenses), <Receipt key="i" className="h-4 w-4" />],
                    [t("dashboard.supplier_outstanding"), money(d.finance.supplierOutstanding), <Landmark key="i" className="h-4 w-4" />],
                  ].map(([k, v, ic], i) => (
                    <div key={i} className="flex items-center justify-between gap-3"><span className="flex items-center gap-2 text-ink-600">{ic}{k}</span><span className="font-semibold tabular-nums text-ink-900">{v}</span></div>
                  ))}
                  <div className="flex flex-wrap gap-2 border-t border-ink-100 pt-3">
                    <Badge tone="blue">{t("dashboard.open_sessions")}: {num(d.finance.openSessions)}</Badge>
                    <Badge tone={d.finance.pendingReview ? "amber" : "green"}>{t("dashboard.closings_pending")}: {num(d.finance.pendingReview)}</Badge>
                  </div>
                </CardBody>
              </Card>
            )}
            {d.employees && (
              <Card>
                <CardHeader title={t("dashboard.employees_overview")} />
                <CardBody>
                  <div className="grid grid-cols-3 gap-3 text-center">
                    <div className="rounded-lg bg-ink-50 p-3"><p className="text-lg font-semibold">{num(d.employees.active)}</p><p className="text-xs text-ink-500">{t("dashboard.active_employees")}</p></div>
                    <div className="rounded-lg bg-emerald-50 p-3"><p className="text-lg font-semibold text-emerald-800">{num(d.employees.onShift)}</p><p className="text-xs text-emerald-700">{t("dashboard.on_shift")}</p></div>
                    <div className="rounded-lg bg-red-50 p-3"><p className="text-lg font-semibold text-red-800">{num(d.employees.absentToday)}</p><p className="text-xs text-red-700">{t("dashboard.absent_today")}</p></div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {Object.entries(d.employees.attendance).map(([k, v]) => <Badge key={k} tone="gray">{t(`status.${k}`)}: {num(v)}</Badge>)}
                  </div>
                  <p className="mb-2 mt-4 text-xs font-semibold text-ink-500">{t("dashboard.upcoming_shifts")}</p>
                  <ul className="space-y-1.5 text-sm">
                    {d.employees.upcoming.length === 0 && <li className="text-ink-400">{t("common.no_data")}</li>}
                    {d.employees.upcoming.map((u) => (
                      <li key={u.id} className="flex items-center justify-between gap-2"><span className="truncate">{u.employee}</span><span className="flex items-center gap-1 text-xs text-ink-500"><Clock className="h-3 w-3" />{dateTime(u.startAt)}</span></li>
                    ))}
                  </ul>
                </CardBody>
              </Card>
            )}
            {d.recent && (
              <Card>
                <CardHeader title={t("dashboard.recent_activity")} actions={can("audit.view") ? <Link href="/audit-logs" className="text-xs font-medium text-brand-700 hover:underline">{t("common.view_all")}</Link> : null} />
                <ul className="divide-y divide-ink-100">
                  {d.recent.length === 0 && <li className="px-5 py-6 text-center text-sm text-ink-400">{t("common.no_data")}</li>}
                  {d.recent.map((r) => (
                    <li key={r.id} className="flex items-start gap-3 px-5 py-2.5">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-ink-800">{t(`audit.${r.action}`)} {r.description && <span className="text-ink-500">· {r.description}</span>}</p>
                        <p className="text-xs text-ink-400">{r.user?.displayName ?? "—"} · {dateTime(r.createdAt)}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
          {d.monthlyExpenses && (
            <Card>
              <CardHeader title={t("dashboard.monthly_expenses")} />
              <CardBody><BarsChart data={d.monthlyExpenses} x="month" y="amount" label={t("nav.expenses")} height={220} color="#257de0" /></CardBody>
            </Card>
          )}
          {d.sales && Number(d.sales.refunds) > 0 && (
            <p className="flex items-center gap-1.5 text-xs text-ink-500"><Undo2 className="h-3.5 w-3.5" />{t("dashboard.refunds_period", { amount: money(d.sales.refunds), n: num(d.sales.refundCount) })}</p>
          )}
          {!d.sales && !d.inventory && !d.finance && <Card><CardBody><p className="text-sm text-ink-500">{t("dashboard.limited")}</p></CardBody></Card>}
        </div>
      )}
    </div>
  );
}
