"use client";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Printer, ShieldCheck } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { api } from "@/lib/client/api";
import { Button, Card, CardHeader, CardBody, PageHeader, KV, StatusBadge, DataTable, Skeleton, Badge, useConfirm, useToast } from "@/components/ui";

type D = { session: { id: string; number: string; status: string; openedAt: string; closedAt: string | null; openingBalance: string; expectedBalance: string | null; countedBalance: string | null; difference: string | null; notes: string | null; openedById: string; closedById: string | null; reviewedById: string | null; register: { name: string } }; expected: string; byType: Record<string, string>; byMethod: Record<string, string>; users: Record<string, string>;
  transactions: { id: string; createdAt: string; type: string; method: string; amount: string; referenceType: string | null; notes: string | null; user: string }[] };

export default function SessionDetail() {
  const { id } = useParams<{ id: string }>();
  const { t, money, dateTime, can, user, errorText } = useApp();
  const confirm = useConfirm();
  const toast = useToast();
  const { data: d, reload } = useApi<D>(`/api/cash/sessions/${id}`);
  if (!d) return <Skeleton className="h-96" />;
  const s = d.session;
  const review = async () => {
    const c = await confirm({ title: t("cash.review"), message: t("cash.review_msg"), requireReason: Number(s.difference) !== 0, reasonLabel: t("col.notes") });
    if (!c) return;
    try { await api(`/api/cash/sessions/${id}/review`, { body: { notes: c.reason || null } }); toast.success(t("common.saved")); reload(); } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <div>
      <PageHeader back={<Link href="/cash-registers?tab=sessions" className="mb-2 inline-block text-xs text-ink-500 hover:text-ink-800">← {t("cash.sessions")}</Link>}
        title={<span className="flex items-center gap-3">{s.number} <StatusBadge status={s.status} /></span>} subtitle={s.register.name}
        actions={<>
          <Button variant="secondary" icon={<Printer className="h-4 w-4" />} onClick={() => window.open(`/print/cash-session/${id}`, "_blank")}>{t("cash.closing_report")}</Button>
          {s.status === "CLOSED" && can("cash.approve") && (s.closedById !== user.id || user.roleKey === "owner") && <Button icon={<ShieldCheck className="h-4 w-4" />} onClick={review}>{t("cash.review")}</Button>}
        </>} />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader title={t("cash.summary")} />
          <CardBody>
            <KV cols={1} items={[
              [t("cash.opened_at"), `${dateTime(s.openedAt)} · ${d.users[s.openedById] ?? ""}`], [t("col.closed_at"), s.closedAt ? `${dateTime(s.closedAt)} · ${d.users[s.closedById!] ?? ""}` : "—"],
              [t("cash.opening_balance"), money(s.openingBalance)],
              ...Object.entries(d.byType).filter(([k]) => k !== "OPENING").map(([k, v]) => [t(`cashtxn.${k}`), money(v)] as [string, string]),
              [t("cash.expected_cash"), <b key="e">{money(s.expectedBalance ?? d.expected)}</b>], [t("cash.counted"), money(s.countedBalance)],
              [t("cash.difference"), s.difference === null ? "—" : <Badge key="d" tone={Number(s.difference) === 0 ? "green" : "red"}>{money(s.difference)}</Badge>],
              [t("col.approved_by"), s.reviewedById ? d.users[s.reviewedById] : "—"], [t("col.notes"), s.notes],
            ]} />
          </CardBody>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title={t("cash.transactions")} />
          <DataTable dense rows={d.transactions} columns={[
            { key: "d", header: t("col.date"), render: (r) => dateTime(r.createdAt) }, { key: "t", header: t("col.type"), render: (r) => <Badge>{t(`cashtxn.${r.type}`)}</Badge> },
            { key: "m", header: t("col.method"), render: (r) => t(`status.${r.method}`) }, { key: "u", header: t("col.user"), render: (r) => r.user },
            { key: "n", header: t("col.notes"), render: (r) => <span className="text-xs">{r.notes ?? r.referenceType ?? ""}</span> },
            { key: "a", header: t("col.amount"), align: "end", render: (r) => <span dir="ltr" className={`tabular-nums ${Number(r.amount) < 0 ? "text-red-700" : ""} ${r.method !== "CASH" ? "text-ink-400" : ""}`}>{money(r.amount, false)}</span> },
          ]} />
        </Card>
      </div>
    </div>
  );
}
