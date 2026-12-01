"use client";
import { useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Plus, Trash2, Send, Check, X, Banknote, Ban, Printer } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { api } from "@/lib/client/api";
import { Button, Card, CardHeader, CardBody, PageHeader, KV, StatusBadge, Skeleton, Dialog, Field, Input, Select, Alert, useConfirm, useToast, Badge } from "@/components/ui";

type P = { id: string; number: string; status: string; periodStart: string; periodEnd: string; baseSalary: string; bonuses: string; allowances: string; deductions: string; advances: string; netPay: string; paymentDate: string | null; paymentMethod: string | null; createdById: string; createdBy: string; approvedBy: string | null; employee: { id: string; fullName: string; code: string; jobTitle: string }; adjustments: { id: string; type: string; amount: string; reason: string; createdAt: string }[] };

export default function PayrollDetail() {
  const { id } = useParams<{ id: string }>();
  const { t, money, date, can, user, errorText } = useApp();
  const confirm = useConfirm();
  const toast = useToast();
  const { data: p, reload } = useApi<P>(`/api/payroll/${id}`);
  const [adj, setAdj] = useState(false);
  const [pay, setPay] = useState(false);
  if (!p) return <Skeleton className="h-96" />;
  const act = async (action: string, extra: Record<string, unknown> = {}, danger = false) => {
    if (action !== "pay" && !(await confirm({ title: t(`payroll.action_${action}`), danger }))) return;
    try { await api(`/api/payroll/${id}`, { body: { action, ...extra } }); toast.success(t("common.saved")); setPay(false); reload(); } catch (e) { toast.error(errorText(e)); }
  };
  const removeAdj = async (aid: string) => {
    try { await api(`/api/payroll/${id}/adjustments/${aid}`, { method: "DELETE" }); reload(); } catch (e) { toast.error(errorText(e)); }
  };
  const self = p.createdById === user.id && user.roleKey !== "owner";
  return (
    <div>
      <PageHeader back={<Link href="/payroll" className="mb-2 inline-block text-xs text-ink-500 hover:text-ink-800">← {t("nav.payroll")}</Link>}
        title={<span className="flex items-center gap-3">{p.number} <StatusBadge status={p.status} /></span>} subtitle={`${p.employee.fullName} · ${date(p.periodStart, true)} – ${date(p.periodEnd, true)}`}
        actions={<>
          {can("payroll.print") && <Button variant="secondary" icon={<Printer className="h-4 w-4" />} onClick={() => window.open(`/print/payslip/${p.id}`, "_blank")}>{t("payroll.print_slip")}</Button>}
          {p.status === "DRAFT" && can("payroll.edit") && <Button icon={<Send className="h-4 w-4" />} onClick={() => act("submit")}>{t("payroll.action_submit")}</Button>}
          {p.status === "PENDING_APPROVAL" && can("payroll.approve") && !self && <><Button variant="success" icon={<Check className="h-4 w-4" />} onClick={() => act("approve")}>{t("common.approve")}</Button><Button variant="secondary" icon={<X className="h-4 w-4" />} onClick={() => act("reject", {}, true)}>{t("common.reject")}</Button></>}
          {p.status === "APPROVED" && can("payroll.pay") && <Button icon={<Banknote className="h-4 w-4" />} onClick={() => setPay(true)}>{t("payroll.action_pay")}</Button>}
          {["DRAFT", "PENDING_APPROVAL", "APPROVED"].includes(p.status) && can("payroll.edit") && <Button variant="ghost" icon={<Ban className="h-4 w-4" />} onClick={() => act("cancel", {}, true)}>{t("payroll.action_cancel")}</Button>}
        </>} />
      {p.status === "PENDING_APPROVAL" && self && <div className="mb-4"><Alert tone="blue">{t("po.awaiting_other")}</Alert></div>}
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title={t("payroll.breakdown")} actions={p.status === "DRAFT" && can("payroll.edit") && <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setAdj(true)}>{t("payroll.add_adjustment")}</Button>} />
          <CardBody>
            <table className="w-full text-sm">
              <tbody className="divide-y divide-ink-100">
                <tr><td className="py-2">{t("col.base_salary")}</td><td className="text-end tabular-nums">{money(p.baseSalary)}</td><td /></tr>
                {p.adjustments.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2"><Badge tone={["BONUS", "ALLOWANCE"].includes(a.type) ? "green" : "red"}>{t(`payadj.${a.type}`)}</Badge> <span className="text-ink-600">{a.reason}</span></td>
                    <td className={`text-end tabular-nums ${["BONUS", "ALLOWANCE"].includes(a.type) ? "text-emerald-700" : "text-red-700"}`}>{["BONUS", "ALLOWANCE"].includes(a.type) ? "+" : "-"}{money(a.amount)}</td>
                    <td className="w-8 text-end">{p.status === "DRAFT" && can("payroll.edit") && <button onClick={() => removeAdj(a.id)} className="p-1 text-ink-400 hover:text-red-600" aria-label={t("common.remove")}><Trash2 className="h-4 w-4" /></button>}</td>
                  </tr>
                ))}
                <tr className="font-semibold"><td className="pt-3 text-base">{t("col.net_pay")}</td><td className="pt-3 text-end text-lg tabular-nums">{money(p.netPay)}</td><td /></tr>
              </tbody>
            </table>
            <p className="mt-3 text-xs text-ink-500">{t("payroll.formula")}</p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("po.details")} />
          <CardBody><KV cols={1} items={[[t("col.employee"), <Link key="e" href={`/employees/${p.employee.id}`} className="text-brand-700 hover:underline">{p.employee.fullName}</Link>], [t("col.job_title"), p.employee.jobTitle], [t("payroll.bonuses_allowances"), money(Number(p.bonuses) + Number(p.allowances))], [t("payroll.deductions_advances"), money(Number(p.deductions) + Number(p.advances))], [t("col.created"), p.createdBy], [t("col.approved_by"), p.approvedBy], [t("payroll.paid_on"), p.paymentDate ? `${date(p.paymentDate)} · ${t(`status.${p.paymentMethod}`)}` : "—"]]} /></CardBody>
        </Card>
      </div>
      {adj && <AdjDialog id={id} onClose={() => setAdj(false)} onDone={() => { setAdj(false); reload(); }} />}
      {pay && <PayDialog onClose={() => setPay(false)} onPay={(m, d) => act("pay", { paymentMethod: m, paymentDate: d })} />}
    </div>
  );
}

function AdjDialog({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: () => void }) {
  const { t, errorText } = useApp();
  const toast = useToast();
  const [f, setF] = useState({ type: "BONUS", amount: "", reason: "" });
  const save = async () => {
    try { await api(`/api/payroll/${id}/adjustments`, { body: { ...f, amount: Number(f.amount) } }); onDone(); } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <Dialog open onClose={onClose} title={t("payroll.add_adjustment")} footer={<><Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button disabled={!(Number(f.amount) > 0) || f.reason.length < 2} onClick={save}>{t("common.add")}</Button></>}>
      <div className="space-y-4">
        <Field label={t("col.type")}><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{["BONUS", "ALLOWANCE", "DEDUCTION", "ADVANCE"].map((x) => <option key={x} value={x}>{t(`payadj.${x}`)}</option>)}</Select></Field>
        <Field label={t("col.amount")} required><Input type="number" min={0} step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
        <Field label={t("common.reason")} required><Input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
        {f.type === "DEDUCTION" && <Alert tone="amber">{t("payroll.deduction_note")}</Alert>}
      </div>
    </Dialog>
  );
}

function PayDialog({ onClose, onPay }: { onClose: () => void; onPay: (method: string, date: string) => void }) {
  const { t } = useApp();
  const [m, setM] = useState("BANK_TRANSFER");
  const [d, setD] = useState(new Date().toISOString().slice(0, 10));
  return (
    <Dialog open onClose={onClose} title={t("payroll.action_pay")} footer={<><Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button onClick={() => onPay(m, d)}>{t("common.confirm")}</Button></>}>
      <div className="space-y-4">
        <Field label={t("col.method")}><Select value={m} onChange={(e) => setM(e.target.value)}>{["BANK_TRANSFER", "CASH", "WALLET"].map((x) => <option key={x} value={x}>{t(`status.${x}`)}</option>)}</Select></Field>
        {m === "CASH" && <p className="text-xs text-amber-700">{t("suppliers.cash_note")}</p>}
        <Field label={t("payroll.paid_on")}><Input type="date" value={d} onChange={(e) => setD(e.target.value)} /></Field>
      </div>
    </Dialog>
  );
}
