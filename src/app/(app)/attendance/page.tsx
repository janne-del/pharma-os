"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { LogIn, LogOut, Pencil, Check, X, UserX } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { useList } from "@/lib/client/use-list";
import { api } from "@/lib/client/api";
import { ymd } from "@/lib/client/format";
import { Button, Card, CardBody, PageHeader, DataTable, Pagination, FilterBar, Select, StatusBadge, Tabs, Dialog, Field, Input, Textarea, Badge, useToast, useConfirm, DateRangeFilter, presetRange, type Column, type Range } from "@/components/ui";

type Rec = { id: string; date: string; status: string; checkIn: string | null; checkOut: string | null; workedMinutes: number; lateMinutes: number; earlyLeaveMinutes: number; breakMinutes: number; notes: string | null; employee: { fullName: string; code: string }; corrections: { id: string }[] };
type Corr = { id: string; reason: string; status: string; createdAt: string; requestedById: string; requestedBy: string; approvedBy: string | null; oldValues: Record<string, unknown>; newValues: Record<string, unknown>; attendance: { date: string; employee: { fullName: string } } };

const hm = (v: string | null) => (v ? new Date(v).toTimeString().slice(0, 5) : "—");

export default function AttendancePage() {
  const { t, can } = useApp();
  const sp = useSearchParams();
  const [tab, setTab] = useState<"records" | "corrections">(sp.get("tab") === "corrections" ? "corrections" : "records");
  return (
    <div>
      <PageHeader title={t("nav.attendance")} subtitle={t("attendance.subtitle")} />
      <SelfClock />
      {can("attendance.view") && (
        <>
          <div className="mb-4 mt-6"><Tabs value={tab} onChange={setTab} tabs={[{ key: "records", label: t("attendance.records") }, ...(can(["attendance.approve", "attendance.edit"]) ? [{ key: "corrections" as const, label: t("attendance.corrections") }] : [])]} /></div>
          {tab === "records" ? <Records /> : <Corrections />}
        </>
      )}
    </div>
  );
}

function SelfClock() {
  const { t, dateTime, errorText, can } = useApp();
  const toast = useToast();
  const me = useApi<{ employee: string | null; today: Rec | null; nextShift: { startAt: string; endAt: string; template: { name: string } | null } | null }>("/api/attendance/me");
  const lookups = useApi<{ employees: { id: string; fullName: string }[] }>(can("attendance.create") ? "/api/lookups" : null);
  const [other, setOther] = useState("");
  const clock = async (kind: "in" | "out", employeeId?: string) => {
    try { await api("/api/attendance/clock", { body: { kind, employeeId: employeeId ?? null } }); toast.success(t(kind === "in" ? "attendance.checked_in" : "attendance.checked_out")); me.reload(); } catch (e) { toast.error(errorText(e)); }
  };
  const today = me.data?.today;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardBody className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold">{t("attendance.my_attendance")}</p>
            {!me.data?.employee ? <p className="text-sm text-ink-500">{t("attendance.no_profile")}</p> : (
              <p className="mt-1 text-sm text-ink-600">
                {today?.checkIn ? `${t("col.check_in")}: ${hm(today.checkIn)}` : t("attendance.not_checked_in")}
                {today?.checkOut && ` · ${t("col.check_out")}: ${hm(today.checkOut)}`}
                {today?.lateMinutes ? <Badge tone="amber" className="ms-2">{t("attendance.late_n", { n: today.lateMinutes })}</Badge> : null}
              </p>
            )}
            {me.data?.nextShift && <p className="mt-1 text-xs text-ink-500">{t("attendance.next_shift")}: {dateTime(me.data.nextShift.startAt)}</p>}
          </div>
          {me.data?.employee && (
            <div className="flex gap-2">
              <Button icon={<LogIn className="h-4 w-4" />} disabled={!!today?.checkIn} onClick={() => clock("in")}>{t("attendance.check_in")}</Button>
              <Button variant="secondary" icon={<LogOut className="h-4 w-4" />} disabled={!today?.checkIn || !!today?.checkOut} onClick={() => clock("out")}>{t("attendance.check_out")}</Button>
            </div>
          )}
        </CardBody>
      </Card>
      {can("attendance.create") && (
        <Card>
          <CardBody className="flex flex-wrap items-end gap-2">
            <Field label={t("attendance.record_for")} className="min-w-[200px] flex-1"><Select value={other} onChange={(e) => setOther(e.target.value)}><option value="">{t("common.select")}</option>{lookups.data?.employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}</Select></Field>
            <Button variant="secondary" disabled={!other} onClick={() => clock("in", other)}>{t("attendance.check_in")}</Button>
            <Button variant="secondary" disabled={!other} onClick={() => clock("out", other)}>{t("attendance.check_out")}</Button>
          </CardBody>
        </Card>
      )}
    </div>
  );
}

function Records() {
  const { t, date, can, errorText } = useApp();
  const toast = useToast();
  const [range, setRange] = useState<Range>(presetRange("7d"));
  const list = useList<Rec>("/api/attendance", { filters: { from: range.from, to: range.to } });
  const lookups = useApi<{ employees: { id: string; fullName: string }[] }>("/api/lookups");
  const [corr, setCorr] = useState<Rec | null>(null);
  const [mark, setMark] = useState(false);
  const cols: Column<Rec>[] = [
    { key: "date", header: t("col.date"), render: (r) => date(r.date, true) },
    { key: "employee", header: t("col.employee"), render: (r) => r.employee.fullName },
    { key: "status", header: t("col.status"), render: (r) => <StatusBadge status={r.status} /> },
    { key: "in", header: t("col.check_in"), render: (r) => hm(r.checkIn) },
    { key: "out", header: t("col.check_out"), render: (r) => hm(r.checkOut) },
    { key: "hours", header: t("col.hours"), align: "end", render: (r) => (r.workedMinutes / 60).toFixed(2) },
    { key: "late", header: t("col.late_minutes"), align: "end", render: (r) => (r.lateMinutes ? <span className="text-amber-700">{r.lateMinutes}</span> : "—") },
    { key: "early", header: t("attendance.early_leave"), align: "end", render: (r) => r.earlyLeaveMinutes || "—" },
    { key: "notes", header: t("col.notes"), render: (r) => <span className="text-xs">{r.notes ?? ""}{r.corrections.length ? <Badge tone="amber" className="ms-1">{t("attendance.correction_pending")}</Badge> : null}</span> },
    { key: "act", header: "", align: "end", hidden: !can(["attendance.edit", "attendance.approve"]), render: (r) => <Button size="sm" variant="ghost" icon={<Pencil className="h-4 w-4" />} onClick={() => setCorr(r)}>{t("attendance.correct")}</Button> },
  ];
  return (
    <Card>
      <FilterBar>
        <DateRangeFilter value={range} onChange={(r) => { setRange(r); list.setFilters({ from: r.from, to: r.to }); }} />
        <Select value={list.filters.employeeId ?? ""} onChange={(e) => list.setFilter("employeeId", e.target.value)} className="w-auto" aria-label={t("col.employee")}>
          <option value="">{t("common.all_employees")}</option>
          {lookups.data?.employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
        </Select>
        <Select value={list.filters.status ?? ""} onChange={(e) => list.setFilter("status", e.target.value)} className="w-auto" aria-label={t("col.status")}>
          <option value="">{t("common.all_statuses")}</option>
          {["PRESENT", "LATE", "ABSENT", "ON_LEAVE", "HALF_DAY"].map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
        </Select>
        {can("attendance.create") && <Button className="ms-auto" variant="secondary" icon={<UserX className="h-4 w-4" />} onClick={() => setMark(true)}>{t("attendance.mark_absence")}</Button>}
      </FilterBar>
      <DataTable columns={cols} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} dense />
      {list.pagination && <Pagination {...list.pagination} />}
      {corr && <CorrectionDialog rec={corr} onClose={() => setCorr(null)} onDone={() => { setCorr(null); list.reload(); }} />}
      {mark && <MarkDialog employees={lookups.data?.employees ?? []} onClose={() => setMark(false)} onDone={() => { setMark(false); list.reload(); }} />}
    </Card>
  );
}

function toLocalInput(v: string | null) {
  if (!v) return "";
  const d = new Date(v);
  return `${ymd(d)}T${d.toTimeString().slice(0, 5)}`;
}

function CorrectionDialog({ rec, onClose, onDone }: { rec: Rec; onClose: () => void; onDone: () => void }) {
  const { t, errorText } = useApp();
  const toast = useToast();
  const [f, setF] = useState({ checkIn: toLocalInput(rec.checkIn), checkOut: toLocalInput(rec.checkOut), breakMinutes: String(rec.breakMinutes), status: rec.status, reason: "" });
  const save = async () => {
    try {
      await api(`/api/attendance/${rec.id}/corrections`, { body: { checkIn: f.checkIn ? new Date(f.checkIn).toISOString() : null, checkOut: f.checkOut ? new Date(f.checkOut).toISOString() : null, breakMinutes: Number(f.breakMinutes) || 0, status: f.status, reason: f.reason } });
      toast.success(t("attendance.correction_submitted"));
      onDone();
    } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <Dialog open onClose={onClose} title={`${t("attendance.correct")} · ${rec.employee.fullName}`} footer={<><Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button disabled={f.reason.trim().length < 3} onClick={save}>{t("common.submit")}</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("col.check_in")}><Input type="datetime-local" value={f.checkIn} onChange={(e) => setF({ ...f, checkIn: e.target.value })} /></Field>
          <Field label={t("col.check_out")}><Input type="datetime-local" value={f.checkOut} onChange={(e) => setF({ ...f, checkOut: e.target.value })} /></Field>
          <Field label={t("attendance.break_minutes")}><Input type="number" min={0} value={f.breakMinutes} onChange={(e) => setF({ ...f, breakMinutes: e.target.value })} /></Field>
          <Field label={t("col.status")}><Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{["PRESENT", "LATE", "ABSENT", "ON_LEAVE", "HALF_DAY"].map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}</Select></Field>
        </div>
        <Field label={t("common.reason")} required><Textarea value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
        <p className="text-xs text-ink-500">{t("attendance.correction_note")}</p>
      </div>
    </Dialog>
  );
}

function MarkDialog({ employees, onClose, onDone }: { employees: { id: string; fullName: string }[]; onClose: () => void; onDone: () => void }) {
  const { t, errorText } = useApp();
  const toast = useToast();
  const [f, setF] = useState({ employeeId: "", date: ymd(new Date()), status: "ABSENT", notes: "" });
  const save = async () => {
    try { await api("/api/attendance", { body: f }); toast.success(t("common.saved")); onDone(); } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <Dialog open onClose={onClose} title={t("attendance.mark_absence")} footer={<><Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button disabled={!f.employeeId} onClick={save}>{t("common.save")}</Button></>}>
      <div className="space-y-4">
        <Field label={t("col.employee")} required><Select value={f.employeeId} onChange={(e) => setF({ ...f, employeeId: e.target.value })}><option value="">{t("common.select")}</option>{employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}</Select></Field>
        <Field label={t("col.date")}><Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label={t("col.status")}><Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{["ABSENT", "ON_LEAVE", "HALF_DAY"].map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}</Select></Field>
        <Field label={t("col.notes")}><Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </div>
    </Dialog>
  );
}

function Corrections() {
  const { t, dateTime, date, can, user, errorText } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const [status, setStatus] = useState("PENDING");
  const { data, loading, error, reload } = useApi<Corr[]>(`/api/attendance/corrections?status=${status}`);
  const fmt = (v: Record<string, unknown>) => Object.entries(v).map(([k, x]) => `${t(`attendance.f_${k}`)}: ${typeof x === "string" && x.includes("T") ? dateTime(x) : x ?? "—"}`).join(" · ");
  const decide = async (c: Corr, approve: boolean) => {
    if (!(await confirm({ title: approve ? t("common.approve") : t("common.reject"), danger: !approve }))) return;
    try { await api(`/api/attendance/corrections/${c.id}`, { body: { approve } }); toast.success(t("common.saved")); reload(); } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <Card>
      <FilterBar><Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto" aria-label={t("col.status")}>{["PENDING", "APPROVED", "REJECTED"].map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}</Select></FilterBar>
      <DataTable rows={data} loading={loading} error={error} onRetry={reload} columns={[
        { key: "e", header: t("col.employee"), render: (c) => <div><p>{c.attendance.employee.fullName}</p><p className="text-xs text-ink-500">{date(c.attendance.date, true)}</p></div> },
        { key: "o", header: t("attendance.old_values"), render: (c) => <span className="text-xs text-ink-500">{fmt(c.oldValues)}</span> },
        { key: "n", header: t("attendance.new_values"), render: (c) => <span className="text-xs">{fmt(c.newValues)}</span> },
        { key: "r", header: t("common.reason"), render: (c) => <span className="text-xs">{c.reason}</span> },
        { key: "by", header: t("col.requested_by"), render: (c) => <span className="text-xs">{c.requestedBy}<br />{dateTime(c.createdAt)}</span> },
        { key: "a", header: "", align: "end", render: (c) => c.status === "PENDING" && can("attendance.approve") && (c.requestedById !== user.id || user.roleKey === "owner") ? <div className="flex justify-end gap-1"><Button size="sm" variant="success" icon={<Check className="h-4 w-4" />} onClick={() => decide(c, true)}>{t("common.approve")}</Button><Button size="sm" variant="ghost" icon={<X className="h-4 w-4" />} onClick={() => decide(c, false)}>{t("common.reject")}</Button></div> : <StatusBadge status={c.status} /> },
      ]} />
    </Card>
  );
}
