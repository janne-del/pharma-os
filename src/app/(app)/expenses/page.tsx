"use client";
import { useState } from "react";
import { Plus, Send, Check, X, Banknote, Pencil } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useList } from "@/lib/client/use-list";
import { useApi } from "@/lib/client/hooks";
import { api } from "@/lib/client/api";
import { ymd } from "@/lib/client/format";
import { Button, Card, PageHeader, DataTable, Pagination, SearchInput, FilterBar, ExportMenu, Select, StatusBadge, Dialog, Field, Input, Textarea, useToast, useConfirm, type Column } from "@/components/ui";

type Row = { id: string; number: string; date: string; amount: string; paymentMethod: string; description: string; status: string; categoryId: string; category: { name: string; nameAr: string }; createdById: string; createdBy: string; approvedBy: string | null; rejectReason: string | null; attachmentPath: string | null };

export default function ExpensesPage() {
  const { t, money, date, name, can, user, errorText } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const list = useList<Row>("/api/expenses", { sort: { sort: "date", dir: "desc" } });
  const lookups = useApi<{ expenseCategories: { id: string; name: string; nameAr: string }[]; paymentMethods: string[] }>("/api/lookups");
  const [form, setForm] = useState<Row | "new" | null>(null);
  const act = async (r: Row, action: string) => {
    const c = await confirm({ title: t(`expenses.action_${action}`), message: `${r.number} · ${money(r.amount)}`, requireReason: action === "reject", danger: action === "reject" });
    if (!c) return;
    try { await api(`/api/expenses/${r.id}`, { body: { action, reason: c.reason || null } }); toast.success(t("common.saved")); list.reload(); } catch (e) { toast.error(errorText(e)); }
  };
  const notSelf = (r: Row) => r.createdById !== user.id || user.roleKey === "owner";
  const cols: Column<Row>[] = [
    { key: "number", header: t("col.number"), render: (r) => <span className="font-mono text-xs">{r.number}</span> },
    { key: "date", header: t("col.date"), sortable: true, render: (r) => date(r.date, true) },
    { key: "category", header: t("col.category"), render: (r) => name(r.category) },
    { key: "description", header: t("col.description"), render: (r) => <div><p className="text-sm">{r.description}</p>{r.rejectReason && <p className="text-xs text-red-700">{r.rejectReason}</p>}{r.attachmentPath && <a href={`/api/uploads/${r.attachmentPath}`} target="_blank" rel="noopener" className="text-xs text-brand-700 underline">{t("expenses.attachment")}</a>}</div> },
    { key: "method", header: t("col.method"), render: (r) => t(`status.${r.paymentMethod}`) },
    { key: "amount", header: t("col.amount"), align: "end", sortable: true, render: (r) => <span className="font-semibold tabular-nums">{money(r.amount)}</span> },
    { key: "status", header: t("col.status"), render: (r) => <StatusBadge status={r.status} /> },
    { key: "by", header: t("col.created"), render: (r) => <span className="text-xs">{r.createdBy}{r.approvedBy ? ` · ✓ ${r.approvedBy}` : ""}</span> },
    { key: "a", header: "", align: "end", render: (r) => (
      <div className="flex justify-end gap-1">
        {["DRAFT", "REJECTED"].includes(r.status) && can("expenses.edit") && <Button size="sm" variant="ghost" icon={<Pencil className="h-4 w-4" />} onClick={() => setForm(r)} aria-label={t("common.edit")} />}
        {r.status === "DRAFT" && can("expenses.create") && <Button size="sm" variant="secondary" icon={<Send className="h-4 w-4" />} onClick={() => act(r, "submit")}>{t("common.submit")}</Button>}
        {r.status === "PENDING_APPROVAL" && can("expenses.approve") && notSelf(r) && <><Button size="sm" variant="success" icon={<Check className="h-4 w-4" />} onClick={() => act(r, "approve")} aria-label={t("common.approve")} /><Button size="sm" variant="ghost" icon={<X className="h-4 w-4" />} onClick={() => act(r, "reject")} aria-label={t("common.reject")} /></>}
        {r.status === "APPROVED" && can("expenses.pay") && <Button size="sm" icon={<Banknote className="h-4 w-4" />} onClick={() => act(r, "pay")}>{t("expenses.action_pay")}</Button>}
      </div>
    ) },
  ];
  return (
    <div>
      <PageHeader title={t("nav.expenses")} subtitle={t("expenses.subtitle")} actions={<>
        <ExportMenu url={list.exportUrl} perm="expenses.export" />
        {can("expenses.create") && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setForm("new")}>{t("expenses.new")}</Button>}
      </>} />
      <Card>
        <FilterBar>
          <SearchInput value={list.q} onChange={list.setQ} className="w-full sm:w-64" />
          <Select value={list.filters.status ?? ""} onChange={(e) => list.setFilter("status", e.target.value)} className="w-auto" aria-label={t("col.status")}>
            <option value="">{t("common.all_statuses")}</option>
            {["DRAFT", "PENDING_APPROVAL", "APPROVED", "PAID", "REJECTED"].map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
          </Select>
          <Select value={list.filters.categoryId ?? ""} onChange={(e) => list.setFilter("categoryId", e.target.value)} className="w-auto" aria-label={t("col.category")}>
            <option value="">{t("common.all_categories")}</option>
            {lookups.data?.expenseCategories.map((c) => <option key={c.id} value={c.id}>{name(c)}</option>)}
          </Select>
          <input type="date" aria-label={t("common.from")} value={list.filters.from ?? ""} onChange={(e) => list.setFilter("from", e.target.value)} className="h-9 rounded-lg border border-ink-200 px-2 text-xs" />
          <input type="date" aria-label={t("common.to")} value={list.filters.to ?? ""} onChange={(e) => list.setFilter("to", e.target.value)} className="h-9 rounded-lg border border-ink-200 px-2 text-xs" />
          {list.data && <span className="ms-auto text-sm text-ink-600">{t("col.total")}: <b className="tabular-nums">{money(list.data.sum)}</b></span>}
        </FilterBar>
        <DataTable columns={cols} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.sort} onSort={list.setSort} />
        {list.pagination && <Pagination {...list.pagination} />}
      </Card>
      {form && <ExpenseForm initial={form === "new" ? null : form} categories={lookups.data?.expenseCategories ?? []} methods={lookups.data?.paymentMethods ?? ["CASH"]} onClose={() => setForm(null)} onDone={() => { setForm(null); list.reload(); }} />}
    </div>
  );
}

function ExpenseForm({ initial, categories, methods, onClose, onDone }: { initial: Row | null; categories: { id: string; name: string; nameAr: string }[]; methods: string[]; onClose: () => void; onDone: () => void }) {
  const { t, name, errorText } = useApp();
  const toast = useToast();
  const [f, setF] = useState({ categoryId: initial?.categoryId ?? "", amount: initial?.amount ?? "", date: initial?.date.slice(0, 10) ?? ymd(new Date()), paymentMethod: initial?.paymentMethod ?? "CASH", description: initial?.description ?? "", attachmentPath: initial?.attachmentPath ?? "" });
  const save = async () => {
    try { await api(initial ? `/api/expenses/${initial.id}` : "/api/expenses", { method: initial ? "PUT" : "POST", body: { ...f, amount: Number(f.amount), attachmentPath: f.attachmentPath || null } }); toast.success(t("common.saved")); onDone(); } catch (e) { toast.error(errorText(e)); }
  };
  const upload = async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    const csrf = decodeURIComponent(document.cookie.split("; ").find((c) => c.startsWith("pos_csrf="))?.split("=")[1] ?? "");
    const res = await fetch("/api/uploads", { method: "POST", body: fd, headers: { "x-csrf-token": csrf } });
    const j = await res.json().catch(() => null);
    if (!res.ok || !j?.ok) return toast.error(t(`errors.${j?.error?.code ?? "server_error"}`, j?.error?.params));
    setF((x) => ({ ...x, attachmentPath: j.data.path }));
    toast.success(t("expenses.uploaded"));
  };
  const allMethods = Array.from(new Set([...methods, "BANK_TRANSFER"]));
  return (
    <Dialog open onClose={onClose} title={initial ? t("expenses.edit") : t("expenses.new")} footer={<><Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button disabled={!f.categoryId || !(Number(f.amount) > 0) || f.description.length < 2} onClick={save}>{t("common.save_draft")}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("col.category")} required><Select value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })}><option value="">{t("common.select")}</option>{categories.map((c) => <option key={c.id} value={c.id}>{name(c)}</option>)}</Select></Field>
        <Field label={t("col.amount")} required><Input type="number" min={0} step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
        <Field label={t("col.date")}><Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label={t("col.method")}><Select value={f.paymentMethod} onChange={(e) => setF({ ...f, paymentMethod: e.target.value })}>{allMethods.map((m) => <option key={m} value={m}>{t(`status.${m}`)}</option>)}</Select></Field>
        <Field label={t("col.description")} required className="sm:col-span-2"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label={t("expenses.attachment")} hint={t("expenses.attachment_hint")} className="sm:col-span-2">
          <div className="flex items-center gap-2">
            <input type="file" accept="application/pdf,image/png,image/jpeg" aria-label={t("expenses.attachment")} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} className="block w-full text-sm file:me-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-brand-800" />
            {f.attachmentPath && <a href={`/api/uploads/${f.attachmentPath}`} target="_blank" rel="noopener" className="shrink-0 text-xs text-brand-700 underline">{t("common.view")}</a>}
          </div>
        </Field>
      </div>
    </Dialog>
  );
}
