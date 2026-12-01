"use client";
import Link from "next/link";
import clsx from "clsx";
import { CheckCheck, RefreshCw, Bell } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useList } from "@/lib/client/use-list";
import { api } from "@/lib/client/api";
import { Button, Card, PageHeader, Pagination, FilterBar, Select, Badge, EmptyState, Skeleton, useToast } from "@/components/ui";

type N = { id: string; category: string; priority: string; titleKey: string; params: Record<string, unknown> | null; link: string | null; readAt: string | null; createdAt: string };

export default function NotificationsPage() {
  const { t, dateTime, can, errorText } = useApp();
  const toast = useToast();
  const list = useList<N>("/api/notifications");
  const mark = async (body: Record<string, unknown>) => { await api("/api/notifications", { body }); list.reload(); };
  const refresh = async () => {
    try { const r = await api<{ created: number }>("/api/notifications/run", { body: {} }); toast.success(t("notifications.generated", { n: r.created })); list.reload(); } catch (e) { toast.error(errorText(e)); }
  };
  const tone = (p: string) => (p === "CRITICAL" ? "red" : p === "HIGH" ? "amber" : p === "NORMAL" ? "blue" : "gray") as "red" | "amber" | "blue" | "gray";
  return (
    <div>
      <PageHeader title={t("nav.notifications")} subtitle={t("notifications.subtitle", { n: (list.data?.unread as number) ?? 0 })} actions={<>
        {can("notifications.manage") && <Button variant="secondary" icon={<RefreshCw className="h-4 w-4" />} onClick={refresh}>{t("notifications.run_checks")}</Button>}
        <Button variant="secondary" icon={<CheckCheck className="h-4 w-4" />} onClick={() => mark({ all: true })}>{t("notifications.mark_all")}</Button>
      </>} />
      <Card>
        <FilterBar>
          <Select value={list.filters.unread ?? ""} onChange={(e) => list.setFilter("unread", e.target.value)} className="w-auto" aria-label={t("col.status")}><option value="">{t("notifications.all")}</option><option value="1">{t("notifications.unread")}</option></Select>
          <Select value={list.filters.category ?? ""} onChange={(e) => list.setFilter("category", e.target.value)} className="w-auto" aria-label={t("col.category")}><option value="">{t("common.all_categories")}</option>{["LOW_STOCK", "OUT_OF_STOCK", "EXPIRY", "APPROVAL", "CASH", "ATTENDANCE", "SHIFT", "PURCHASE", "SUPPLIER", "SYSTEM"].map((c) => <option key={c} value={c}>{t(`notifcat.${c}`)}</option>)}</Select>
        </FilterBar>
        {list.loading && !list.rows ? <div className="space-y-2 p-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-14" />)}</div> : !list.rows?.length ? <EmptyState icon={<Bell className="h-5 w-5" />} title={t("notifications.empty")} /> : (
          <ul className="divide-y divide-ink-100">
            {list.rows.map((n) => (
              <li key={n.id} className={clsx("flex items-start gap-3 px-4 py-3", !n.readAt && "bg-brand-50/30")}>
                <span className={clsx("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-brand-600")} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><Badge tone={tone(n.priority)}>{t(`status.${n.priority}`)}</Badge><Badge>{t(`notifcat.${n.category}`)}</Badge><span className="text-xs text-ink-400">{dateTime(n.createdAt)}</span></div>
                  <p className="mt-1 text-sm text-ink-900">{t(n.titleKey, n.params ?? {})}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  {n.link && <Link href={n.link} onClick={() => !n.readAt && mark({ ids: [n.id] })} className="rounded-md px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50">{t("common.open")}</Link>}
                  <button onClick={() => mark({ ids: [n.id], unread: !!n.readAt })} className="rounded-md px-2 py-1 text-xs text-ink-500 hover:bg-ink-100">{n.readAt ? t("notifications.mark_unread") : t("notifications.mark_read")}</button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {list.pagination && <Pagination {...list.pagination} />}
      </Card>
    </div>
  );
}
