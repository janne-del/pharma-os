"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, LockOpen, Lock, ArrowDownToLine, ArrowUpFromLine } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { useList } from "@/lib/client/use-list";
import { api, ApiError } from "@/lib/client/api";
import { Button, Card, CardHeader, CardBody, PageHeader, Tabs, DataTable, Pagination, FilterBar, Select, StatusBadge, Dialog, Field, Input, Textarea, Badge, Stat, Alert, useToast, useApprover, type Column } from "@/components/ui";

type Reg = { id: string; name: string; isActive: boolean; sessions: { id: string; number: string; openedById: string; openedAt: string }[] };
type Cur = { session: { id: string; number: string; openedAt: string; openingBalance: string; register: { name: string } }; expected: string; byType: Record<string, string>; byMethod: Record<string, string> } | null;
type Sess = { id: string; number: string; status: string; openedAt: string; closedAt: string | null; openingBalance: string; expectedBalance: string | null; countedBalance: string | null; difference: string | null; register: { name: string }; openedBy: string; closedBy: string | null; reviewedBy: string | null };

export default function CashPage() {
  const { t, can } = useApp();
  const sp = useSearchParams();
  const [tab, setTab] = useState<"drawer" | "sessions" | "registers">(sp.get("tab") === "sessions" ? "sessions" : "drawer");
  return (
    <div>
      <PageHeader title={t("nav.cash")} subtitle={t("cash.subtitle")} />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} tabs={[{ key: "drawer", label: t("cash.my_drawer") }, { key: "sessions", label: t("cash.sessions") }, ...(can("cash.manage") ? [{ key: "registers" as const, label: t("cash.registers") }] : [])]} /></div>
      {tab === "drawer" && <Drawer />}
      {tab === "sessions" && <Sessions />}
      {tab === "registers" && <Registers />}
    </div>
  );
}

function Drawer() {
  const { t, money, dateTime, errorText, can } = useApp();
  const router = useRouter();
  const toast = useToast();
  const approver = useApprover();
  const cur = useApi<Cur>("/api/cash/sessions/current");
  const regs = useApi<Reg[]>("/api/cash/registers");
  const [open, setOpen] = useState({ registerId: "", openingBalance: "" });
  const [move, setMove] = useState<"DEPOSIT" | "WITHDRAWAL" | null>(null);
  const [close, setClose] = useState(false);
  if (cur.loading && !cur.data) return null;
  const s = cur.data;
  const doOpen = async () => {
    try { await api("/api/cash/sessions", { body: { registerId: open.registerId, openingBalance: Number(open.openingBalance) || 0 } }); toast.success(t("cash.opened")); cur.reload(); regs.reload(); } catch (e) { toast.error(errorText(e)); }
  };
  if (!s) {
    const free = (regs.data ?? []).filter((r) => r.isActive && r.sessions.length === 0);
    return (
      <Card className="max-w-lg">
        <CardHeader title={t("cash.open_session")} subtitle={t("cash.open_hint")} />
        <CardBody className="space-y-4">
          {!can("cash.create") ? <Alert tone="blue">{t("errors.forbidden")}</Alert> : (
            <>
              <Field label={t("col.register")} required><Select value={open.registerId} onChange={(e) => setOpen({ ...open, registerId: e.target.value })}><option value="">{t("common.select")}</option>{free.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select></Field>
              {regs.data && free.length === 0 && <Alert tone="amber">{t("cash.no_free_register")}</Alert>}
              <Field label={t("cash.opening_balance")}><Input type="number" min={0} step="0.01" value={open.openingBalance} onChange={(e) => setOpen({ ...open, openingBalance: e.target.value })} /></Field>
              <Button icon={<LockOpen className="h-4 w-4" />} disabled={!open.registerId} onClick={doOpen}>{t("cash.open_session")}</Button>
            </>
          )}
        </CardBody>
      </Card>
    );
  }
  const doMove = async (type: "DEPOSIT" | "WITHDRAWAL", amount: number, notes: string) => {
    let appr = null;
    for (let k = 0; k < 3; k++) {
      try { await api(`/api/cash/sessions/${s.session.id}/move`, { body: { type, amount, notes, approver: appr } }); toast.success(t("common.saved")); setMove(null); cur.reload(); return; }
      catch (e) {
        if (e instanceof ApiError && e.code.startsWith("approval_")) { if (e.code !== "approval_required") toast.error(errorText(e)); appr = await approver({ message: t("cash.withdraw_approval") }); if (!appr) return; continue; }
        toast.error(errorText(e)); return;
      }
    }
  };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={t("cash.expected_cash")} value={money(s.expected)} sub={`${s.session.register.name} · ${s.session.number}`} />
        <Stat label={t("cash.opening_balance")} value={money(s.session.openingBalance)} tone="gray" sub={dateTime(s.session.openedAt)} />
        <Stat label={t("cash.cash_sales")} value={money(s.byType.SALE ?? 0)} tone="blue" />
        <Stat label={t("cash.refunds_out")} value={money(Number(s.byType.REFUND ?? 0) + Number(s.byType.EXPENSE ?? 0) + Number(s.byType.WITHDRAWAL ?? 0) + Number(s.byType.SUPPLIER_PAYMENT ?? 0) + Number(s.byType.PAYROLL ?? 0))} tone="amber" />
      </div>
      <Card>
        <CardBody className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={<ArrowDownToLine className="h-4 w-4" />} onClick={() => setMove("DEPOSIT")}>{t("cash.deposit")}</Button>
          <Button variant="secondary" icon={<ArrowUpFromLine className="h-4 w-4" />} onClick={() => setMove("WITHDRAWAL")}>{t("cash.withdraw")}</Button>
          <Button variant="secondary" onClick={() => router.push(`/cash-registers/sessions/${s.session.id}`)}>{t("cash.view_transactions")}</Button>
          <Button className="ms-auto" variant="danger" icon={<Lock className="h-4 w-4" />} onClick={() => setClose(true)}>{t("cash.close_session")}</Button>
        </CardBody>
      </Card>
      {Object.keys(s.byMethod).length > 0 && (
        <Card><CardHeader title={t("cash.non_cash_note")} /><CardBody className="flex flex-wrap gap-2">{Object.entries(s.byMethod).map(([m, v]) => <Badge key={m} tone="gray">{t(`status.${m}`)}: {money(v)}</Badge>)}</CardBody></Card>
      )}
      {move && <MoveDialog type={move} onClose={() => setMove(null)} onSubmit={doMove} />}
      {close && <CloseDialog sessionId={s.session.id} expected={s.expected} onClose={() => setClose(false)} onDone={(id) => { setClose(false); cur.reload(); router.push(`/cash-registers/sessions/${id}`); }} />}
    </div>
  );
}

function MoveDialog({ type, onClose, onSubmit }: { type: "DEPOSIT" | "WITHDRAWAL"; onClose: () => void; onSubmit: (type: "DEPOSIT" | "WITHDRAWAL", amount: number, notes: string) => Promise<void> }) {
  const { t } = useApp();
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  return (
    <Dialog open onClose={onClose} title={type === "DEPOSIT" ? t("cash.deposit") : t("cash.withdraw")} footer={<><Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button disabled={!(Number(amount) > 0) || notes.trim().length < 3} onClick={() => onSubmit(type, Number(amount), notes)}>{t("common.confirm")}</Button></>}>
      <div className="space-y-4">
        <Field label={t("col.amount")} required><Input type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></Field>
        <Field label={t("common.reason")} required><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
    </Dialog>
  );
}

const DENOMS = [200, 100, 50, 20, 10, 5, 1, 0.5, 0.25];
function CloseDialog({ sessionId, expected, onClose, onDone }: { sessionId: string; expected: string; onClose: () => void; onDone: (id: string) => void }) {
  const { t, money, errorText } = useApp();
  const toast = useToast();
  const [counts, setCounts] = useState<Record<number, string>>({});
  const [manual, setManual] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const fromDenoms = DENOMS.reduce((a, d) => a + d * (Number(counts[d]) || 0), 0);
  const counted = manual !== "" ? Number(manual) : fromDenoms;
  const diff = counted - Number(expected);
  const go = async () => {
    setBusy(true);
    try { await api(`/api/cash/sessions/${sessionId}/close`, { body: { counted: Math.round(counted * 100) / 100, notes: notes || null } }); toast.success(t("cash.closed")); onDone(sessionId); } catch (e) { toast.error(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} size="lg" title={t("cash.close_session")} footer={<><Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button variant="danger" loading={busy} onClick={go}>{t("cash.confirm_close")}</Button></>}>
      <div className="grid gap-6 sm:grid-cols-2">
        <div>
          <p className="mb-2 text-sm font-medium">{t("cash.count_by_denomination")}</p>
          <div className="space-y-1.5">
            {DENOMS.map((d) => (
              <div key={d} className="flex items-center gap-2 text-sm"><span className="w-16 tabular-nums">{d} ×</span><input type="number" min={0} value={counts[d] ?? ""} onChange={(e) => setCounts({ ...counts, [d]: e.target.value })} className="h-8 w-20 rounded-md border border-ink-200 px-2 tabular-nums" aria-label={`${d}`} /><span className="text-ink-500 tabular-nums">{money(d * (Number(counts[d]) || 0), false)}</span></div>
            ))}
          </div>
        </div>
        <div className="space-y-4">
          <Field label={t("cash.counted_manual")} hint={t("cash.counted_manual_hint")}><Input type="number" step="0.01" min={0} value={manual} onChange={(e) => setManual(e.target.value)} /></Field>
          <div className="space-y-2 rounded-xl bg-ink-50 p-4 text-sm">
            <div className="flex justify-between"><span>{t("cash.expected_cash")}</span><span className="tabular-nums">{money(expected)}</span></div>
            <div className="flex justify-between"><span>{t("cash.counted")}</span><span className="tabular-nums">{money(counted)}</span></div>
            <div className={`flex justify-between border-t border-ink-200 pt-2 font-semibold ${Math.abs(diff) < 0.005 ? "text-emerald-700" : "text-red-700"}`}><span>{t("cash.difference")}</span><span className="tabular-nums" dir="ltr">{diff > 0 ? "+" : ""}{money(diff, false)}</span></div>
          </div>
          <Field label={t("col.notes")}><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        </div>
      </div>
    </Dialog>
  );
}

function Sessions() {
  const { t, money, dateTime } = useApp();
  const router = useRouter();
  const list = useList<Sess>("/api/cash/sessions");
  const cols: Column<Sess>[] = [
    { key: "number", header: t("col.number"), render: (r) => <span className="font-mono text-xs">{r.number}</span> },
    { key: "register", header: t("col.register"), render: (r) => r.register.name },
    { key: "openedBy", header: t("col.user"), render: (r) => r.openedBy },
    { key: "openedAt", header: t("cash.opened_at"), render: (r) => dateTime(r.openedAt) },
    { key: "closedAt", header: t("col.closed_at"), render: (r) => dateTime(r.closedAt) },
    { key: "expected", header: t("col.expected"), align: "end", render: (r) => money(r.expectedBalance) },
    { key: "counted", header: t("col.counted"), align: "end", render: (r) => money(r.countedBalance) },
    { key: "difference", header: t("col.difference"), align: "end", render: (r) => r.difference === null ? "—" : <span className={Number(r.difference) === 0 ? "text-emerald-700" : "font-semibold text-red-700"} dir="ltr">{money(r.difference, false)}</span> },
    { key: "status", header: t("col.status"), render: (r) => <StatusBadge status={r.status} /> },
  ];
  return (
    <Card>
      <FilterBar>
        <Select value={list.filters.status ?? ""} onChange={(e) => list.setFilter("status", e.target.value)} className="w-auto" aria-label={t("col.status")}>
          <option value="">{t("common.all_statuses")}</option>
          {["OPEN", "CLOSED", "REVIEWED"].map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
        </Select>
      </FilterBar>
      <DataTable columns={cols} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} onRowClick={(r) => router.push(`/cash-registers/sessions/${r.id}`)} />
      {list.pagination && <Pagination {...list.pagination} />}
    </Card>
  );
}

function Registers() {
  const { t, errorText } = useApp();
  const toast = useToast();
  const { data, loading, reload } = useApi<Reg[]>("/api/cash/registers");
  const [name, setName] = useState("");
  const add = async () => { try { await api("/api/cash/registers", { body: { name } }); setName(""); reload(); } catch (e) { toast.error(errorText(e)); } };
  const toggle = async (r: Reg) => { try { await api(`/api/cash/registers/${r.id}`, { method: "PATCH", body: { name: r.name, isActive: !r.isActive } }); reload(); } catch (e) { toast.error(errorText(e)); } };
  return (
    <Card>
      <CardHeader title={t("cash.registers")} actions={<div className="flex gap-2"><Input className="h-8 w-40" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("col.name")} aria-label={t("col.name")} /><Button size="sm" icon={<Plus className="h-4 w-4" />} disabled={!name.trim()} onClick={add}>{t("common.add")}</Button></div>} />
      <DataTable loading={loading} rows={data} columns={[
        { key: "n", header: t("col.name"), render: (r) => r.name },
        { key: "s", header: t("col.status"), render: (r) => <StatusBadge status={r.isActive ? "ACTIVE" : "INACTIVE"} /> },
        { key: "o", header: t("cash.current_session"), render: (r) => r.sessions[0]?.number ?? "—" },
        { key: "a", header: "", align: "end", render: (r) => <Button size="sm" variant="ghost" disabled={r.sessions.length > 0} onClick={() => toggle(r)}>{r.isActive ? t("common.deactivate") : t("common.activate")}</Button> },
      ]} />
    </Card>
  );
}
