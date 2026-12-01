"use client";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import clsx from "clsx";
import { ChevronLeft, ChevronRight, Plus, Repeat, Check, X, Ban, AlertTriangle } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { api, ApiError, qs } from "@/lib/client/api";
import { addDays, ymd } from "@/lib/client/format";
import { Button, Card, CardHeader, PageHeader, Tabs, Dialog, Field, Input, Select, Checkbox, DataTable, StatusBadge, Badge, useToast, useConfirm, Alert, Textarea } from "@/components/ui";

type Tpl = { id: string; name: string; nameAr: string | null; startTime: string; endTime: string; breakMinutes: number; minStaff: number; color: string; isActive: boolean };
type Asg = { id: string; date: string; startAt: string; endAt: string; status: string; notes: string | null; employee: { id: string; fullName: string }; template: { id: string; name: string; nameAr: string | null; color: string } | null };
type Cov = { date: string; templateId: string; template: string; templateAr: string | null; staffed: number; required: number; understaffed: boolean };

function startOfWeek(d: Date) { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 1) % 7)); x.setHours(0, 0, 0, 0); return x; } // Saturday

export default function ShiftsPage() {
  const { t, can } = useApp();
  const sp = useSearchParams();
  const [tab, setTab] = useState<"schedule" | "templates" | "swaps">(sp.get("tab") === "swaps" ? "swaps" : "schedule");
  return (
    <div>
      <PageHeader title={t("nav.shifts")} subtitle={t("shifts.subtitle")} />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} tabs={[{ key: "schedule", label: t("shifts.schedule") }, ...(can(["shifts.manage", "shifts.view"]) ? [{ key: "templates" as const, label: t("shifts.templates") }] : []), { key: "swaps", label: t("shifts.swaps") }]} /></div>
      {tab === "schedule" && <Schedule />}
      {tab === "templates" && <Templates />}
      {tab === "swaps" && <Swaps />}
    </div>
  );
}

function Schedule() {
  const { t, can, name, locale, dir, errorText } = useApp();
  const toast = useToast();
  const [mode, setMode] = useState<"week" | "month">("week");
  const [anchor, setAnchor] = useState(() => new Date());
  const [empFilter, setEmpFilter] = useState("");
  const [assign, setAssign] = useState<{ date?: string; employeeId?: string } | null>(null);
  const [swap, setSwap] = useState<Asg | null>(null);
  const days = useMemo(() => {
    if (mode === "week") { const s = startOfWeek(anchor); return Array.from({ length: 7 }, (_, i) => addDays(s, i)); }
    const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const n = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate();
    return Array.from({ length: n }, (_, i) => addDays(first, i));
  }, [mode, anchor]);
  const from = ymd(days[0]);
  const to = ymd(days[days.length - 1]);
  const asg = useApi<Asg[]>(`/api/shifts${qs({ from, to, employeeId: empFilter })}`);
  const cov = useApi<Cov[]>(`/api/shifts/coverage${qs({ from, to })}`);
  const lookups = useApi<{ employees: { id: string; fullName: string }[]; shiftTemplates: Tpl[] }>("/api/lookups");
  const employees = (lookups.data?.employees ?? []).filter((e) => !empFilter || e.id === empFilter);
  const byKey = useMemo(() => {
    const m = new Map<string, Asg[]>();
    for (const a of asg.data ?? []) { const k = `${a.employee.id}|${a.date.slice(0, 10)}`; m.set(k, [...(m.get(k) ?? []), a]); }
    return m;
  }, [asg.data]);
  const under = (cov.data ?? []).filter((c) => c.understaffed && c.required > 0);
  const step = (n: number) => setAnchor((a) => (mode === "week" ? addDays(a, 7 * n) : new Date(a.getFullYear(), a.getMonth() + n, 1)));
  const Prev = dir === "rtl" ? ChevronRight : ChevronLeft;
  const Next = dir === "rtl" ? ChevronLeft : ChevronRight;
  const dayLabel = (d: Date) => d.toLocaleDateString(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { weekday: "short", day: "numeric", month: mode === "month" ? undefined : "short" });
  const cancel = async (a: Asg) => {
    try { await api(`/api/shifts/${a.id}`, { method: "PATCH", body: { status: "CANCELLED" } }); asg.reload(); cov.reload(); } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-4 py-3">
          <div className="flex items-center gap-1">
            <Button size="sm" variant="secondary" onClick={() => step(-1)} aria-label={t("table.prev")}><Prev className="h-4 w-4" /></Button>
            <Button size="sm" variant="secondary" onClick={() => setAnchor(new Date())}>{t("range.today")}</Button>
            <Button size="sm" variant="secondary" onClick={() => step(1)} aria-label={t("table.next")}><Next className="h-4 w-4" /></Button>
          </div>
          <span className="text-sm font-medium">{from} → {to}</span>
          <div className="flex rounded-lg border border-ink-200 p-0.5">
            {(["week", "month"] as const).map((m) => <button key={m} onClick={() => setMode(m)} className={clsx("rounded-md px-3 py-1 text-xs font-medium", mode === m ? "bg-brand-700 text-white" : "text-ink-600")}>{t(`shifts.${m}`)}</button>)}
          </div>
          {can(["shifts.manage", "shifts.create"]) && (
            <Select value={empFilter} onChange={(e) => setEmpFilter(e.target.value)} className="h-8 w-auto text-xs" aria-label={t("col.employee")}>
              <option value="">{t("common.all_employees")}</option>
              {lookups.data?.employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
            </Select>
          )}
          {can("shifts.create") && <Button size="sm" className="ms-auto" icon={<Plus className="h-4 w-4" />} onClick={() => setAssign({})}>{t("shifts.assign")}</Button>}
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full border-collapse text-xs">
            <thead>
              <tr className="bg-ink-50/60">
                <th className="sticky start-0 z-10 min-w-[160px] bg-ink-50 px-3 py-2 text-start font-medium text-ink-500">{t("col.employee")}</th>
                {days.map((d) => <th key={d.toISOString()} className={clsx("min-w-[110px] border-s border-ink-100 px-2 py-2 text-center font-medium", ymd(d) === ymd(new Date()) ? "text-brand-800" : "text-ink-500")}>{dayLabel(d)}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {employees.map((e) => (
                <tr key={e.id}>
                  <td className="sticky start-0 z-10 bg-white px-3 py-2 font-medium text-ink-800">{e.fullName}</td>
                  {days.map((d) => {
                    const list = byKey.get(`${e.id}|${ymd(d)}`) ?? [];
                    return (
                      <td key={d.toISOString()} className="group h-14 border-s border-ink-100 p-1 align-top">
                        <div className="space-y-1">
                          {list.map((a) => (
                            <div key={a.id} className="relative rounded-md px-1.5 py-1 text-white" style={{ background: a.template?.color ?? "#4f5a58" }}>
                              <p className="truncate font-medium">{a.template ? name(a.template) : t("shifts.custom")}</p>
                              <p dir="ltr" className="opacity-90">{new Date(a.startAt).toTimeString().slice(0, 5)}–{new Date(a.endAt).toTimeString().slice(0, 5)}</p>
                              <div className="absolute end-0.5 top-0.5 hidden gap-0.5 group-hover:flex">
                                <button title={t("shifts.request_swap")} aria-label={t("shifts.request_swap")} onClick={() => setSwap(a)} className="rounded bg-black/20 p-0.5"><Repeat className="h-3 w-3" /></button>
                                {can("shifts.edit") && <button title={t("common.cancel")} aria-label={t("common.cancel")} onClick={() => cancel(a)} className="rounded bg-black/20 p-0.5"><Ban className="h-3 w-3" /></button>}
                              </div>
                            </div>
                          ))}
                          {!list.length && can("shifts.create") && <button onClick={() => setAssign({ date: ymd(d), employeeId: e.id })} className="hidden h-10 w-full items-center justify-center rounded-md border border-dashed border-ink-200 text-ink-400 hover:border-brand-400 hover:text-brand-700 group-hover:flex" aria-label={t("shifts.assign")}><Plus className="h-3.5 w-3.5" /></button>}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card>
        <CardHeader title={t("shifts.coverage")} subtitle={t("shifts.coverage_hint")} />
        <div className="p-4">
          {under.length === 0 ? <Alert tone="green">{t("shifts.fully_staffed")}</Alert> : (
            <div className="flex flex-wrap gap-2">
              {under.slice(0, 60).map((c) => <Badge key={`${c.date}${c.templateId}`} tone="amber"><AlertTriangle className="h-3 w-3" />{c.date} · {name({ name: c.template, nameAr: c.templateAr })}: {c.staffed}/{c.required}</Badge>)}
            </div>
          )}
        </div>
      </Card>
      {assign && <AssignDialog init={assign} templates={lookups.data?.shiftTemplates ?? []} employees={lookups.data?.employees ?? []} onClose={() => setAssign(null)} onDone={() => { setAssign(null); asg.reload(); cov.reload(); }} />}
      {swap && <SwapDialog asg={swap} employees={lookups.data?.employees ?? []} onClose={() => setSwap(null)} />}
    </div>
  );
}

function AssignDialog({ init, templates, employees, onClose, onDone }: { init: { date?: string; employeeId?: string }; templates: Tpl[]; employees: { id: string; fullName: string }[]; onClose: () => void; onDone: () => void }) {
  const { t, name, errorText } = useApp();
  const toast = useToast();
  const [emps, setEmps] = useState<string[]>(init.employeeId ? [init.employeeId] : []);
  const [from, setFrom] = useState(init.date ?? ymd(new Date()));
  const [to, setTo] = useState(init.date ?? ymd(new Date()));
  const [weekdays, setWeekdays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [tpl, setTpl] = useState(templates[0]?.id ?? "");
  const [custom, setCustom] = useState({ startTime: "09:00", endTime: "17:00" });
  const [busy, setBusy] = useState(false);
  const [conflicts, setConflicts] = useState<{ employeeId: string; date: string }[]>([]);
  const dates: string[] = [];
  for (let d = new Date(`${from}T00:00:00`); d <= new Date(`${to}T00:00:00`) && dates.length < 62; d = addDays(d, 1)) if (weekdays.includes(d.getDay())) dates.push(ymd(d));
  const save = async () => {
    setBusy(true);
    setConflicts([]);
    try {
      const r = await api<{ created: number }>("/api/shifts", { body: { employeeIds: emps, dates, ...(tpl ? { templateId: tpl } : custom) } });
      toast.success(t("shifts.assigned", { n: r.created }));
      onDone();
    } catch (e) {
      if (e instanceof ApiError && e.code === "shift_conflict") setConflicts((e.params?.conflicts as { employeeId: string; date: string }[]) ?? []);
      toast.error(errorText(e));
    } finally { setBusy(false); }
  };
  const wd = [6, 0, 1, 2, 3, 4, 5];
  return (
    <Dialog open onClose={onClose} size="lg" title={t("shifts.assign")} footer={<><Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button loading={busy} disabled={!emps.length || !dates.length} onClick={save}>{t("shifts.assign_n", { n: emps.length * dates.length })}</Button></>}>
      <div className="space-y-4">
        <Field label={t("nav.employees")} required>
          <div className="grid max-h-40 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-ink-200 p-2">
            {employees.map((e) => <Checkbox key={e.id} label={e.fullName} checked={emps.includes(e.id)} onChange={(x) => setEmps(x.target.checked ? [...emps, e.id] : emps.filter((y) => y !== e.id))} />)}
          </div>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("common.from")}><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label={t("common.to")}><Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
        <Field label={t("shifts.weekdays")}><div className="flex flex-wrap gap-3">{wd.map((d) => <Checkbox key={d} label={t(`weekday.${d}`)} checked={weekdays.includes(d)} onChange={(e) => setWeekdays(e.target.checked ? [...weekdays, d] : weekdays.filter((x) => x !== d))} />)}</div></Field>
        <Field label={t("shifts.template")}>
          <Select value={tpl} onChange={(e) => setTpl(e.target.value)}>
            {templates.map((x) => <option key={x.id} value={x.id}>{name(x)} ({x.startTime}–{x.endTime})</option>)}
            <option value="">{t("shifts.custom")}</option>
          </Select>
        </Field>
        {!tpl && <div className="grid gap-4 sm:grid-cols-2"><Field label={t("col.start")}><Input type="time" value={custom.startTime} onChange={(e) => setCustom({ ...custom, startTime: e.target.value })} /></Field><Field label={t("col.end")}><Input type="time" value={custom.endTime} onChange={(e) => setCustom({ ...custom, endTime: e.target.value })} /></Field></div>}
        {conflicts.length > 0 && <Alert tone="red" title={t("errors.shift_conflict")}>{conflicts.map((c) => `${employees.find((e) => e.id === c.employeeId)?.fullName ?? ""} ${c.date}`).join(" · ")}</Alert>}
      </div>
    </Dialog>
  );
}

function SwapDialog({ asg, employees, onClose }: { asg: Asg; employees: { id: string; fullName: string }[]; onClose: () => void }) {
  const { t, errorText, dateTime } = useApp();
  const toast = useToast();
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const save = async () => {
    try { await api("/api/shift-swaps", { body: { assignmentId: asg.id, toEmployeeId: to, reason } }); toast.success(t("shifts.swap_requested")); onClose(); } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <Dialog open onClose={onClose} title={t("shifts.request_swap")} footer={<><Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button disabled={!to} onClick={save}>{t("common.submit")}</Button></>}>
      <div className="space-y-4">
        <p className="text-sm">{asg.employee.fullName} · {dateTime(asg.startAt)}</p>
        <Field label={t("shifts.swap_with")} required><Select value={to} onChange={(e) => setTo(e.target.value)}><option value="">{t("common.select")}</option>{employees.filter((e) => e.id !== asg.employee.id).map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}</Select></Field>
        <Field label={t("common.reason")}><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </div>
    </Dialog>
  );
}

function Templates() {
  const { t, can, name, errorText } = useApp();
  const toast = useToast();
  const { data, loading, reload } = useApi<Tpl[]>("/api/shift-templates");
  const [edit, setEdit] = useState<Partial<Tpl> | null>(null);
  const save = async () => {
    if (!edit) return;
    const body = { name: edit.name, nameAr: edit.nameAr || null, startTime: edit.startTime, endTime: edit.endTime, breakMinutes: Number(edit.breakMinutes) || 0, minStaff: Number(edit.minStaff) || 0, color: edit.color ?? "#047857", isActive: edit.isActive ?? true };
    try { await api(edit.id ? `/api/shift-templates/${edit.id}` : "/api/shift-templates", { method: edit.id ? "PATCH" : "POST", body }); toast.success(t("common.saved")); setEdit(null); reload(); } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <Card>
      <CardHeader title={t("shifts.templates")} actions={can("shifts.manage") && <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({ startTime: "08:00", endTime: "16:00", breakMinutes: 30, minStaff: 1, color: "#047857", isActive: true })}>{t("common.add")}</Button>} />
      <DataTable loading={loading} rows={data} onRowClick={can("shifts.manage") ? (r) => setEdit(r) : undefined} columns={[
        { key: "n", header: t("col.name"), render: (r) => <span className="flex items-center gap-2"><span className="h-3 w-3 rounded" style={{ background: r.color }} />{name(r)}</span> },
        { key: "t", header: t("shifts.hours"), render: (r) => <span dir="ltr">{r.startTime}–{r.endTime}</span> },
        { key: "b", header: t("attendance.break_minutes"), align: "end", render: (r) => r.breakMinutes },
        { key: "m", header: t("shifts.min_staff"), align: "end", render: (r) => r.minStaff },
        { key: "s", header: t("col.status"), render: (r) => <StatusBadge status={r.isActive ? "ACTIVE" : "INACTIVE"} /> },
      ]} />
      {edit && (
        <Dialog open onClose={() => setEdit(null)} title={edit.id ? t("common.edit") : t("common.add")} footer={<><Button variant="secondary" onClick={() => setEdit(null)}>{t("common.cancel")}</Button><Button disabled={!edit.name} onClick={save}>{t("common.save")}</Button></>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("col.name")} required><Input value={edit.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label={t("col.name_ar")}><Input value={edit.nameAr ?? ""} onChange={(e) => setEdit({ ...edit, nameAr: e.target.value })} /></Field>
            <Field label={t("col.start")}><Input type="time" value={edit.startTime} onChange={(e) => setEdit({ ...edit, startTime: e.target.value })} /></Field>
            <Field label={t("col.end")} hint={t("shifts.overnight_hint")}><Input type="time" value={edit.endTime} onChange={(e) => setEdit({ ...edit, endTime: e.target.value })} /></Field>
            <Field label={t("attendance.break_minutes")}><Input type="number" min={0} value={edit.breakMinutes} onChange={(e) => setEdit({ ...edit, breakMinutes: Number(e.target.value) })} /></Field>
            <Field label={t("shifts.min_staff")}><Input type="number" min={0} value={edit.minStaff} onChange={(e) => setEdit({ ...edit, minStaff: Number(e.target.value) })} /></Field>
            <Field label={t("shifts.color")}><Input type="color" value={edit.color} onChange={(e) => setEdit({ ...edit, color: e.target.value })} className="h-10 p-1" /></Field>
            <Field label={t("col.status")}><Checkbox label={t("status.ACTIVE")} checked={edit.isActive ?? true} onChange={(e) => setEdit({ ...edit, isActive: e.target.checked })} /></Field>
          </div>
        </Dialog>
      )}
    </Card>
  );
}

function Swaps() {
  const { t, dateTime, can, user, errorText, name } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, reload } = useApi<{ id: string; status: string; reason: string | null; createdAt: string; requestedById: string; toEmployee: { fullName: string }; assignment: { startAt: string; employee: { fullName: string }; template: { name: string; nameAr: string | null } | null } }[]>("/api/shift-swaps");
  const decide = async (id: string, approve: boolean) => {
    if (!(await confirm({ title: approve ? t("common.approve") : t("common.reject"), danger: !approve }))) return;
    try { await api(`/api/shift-swaps/${id}`, { body: { approve } }); toast.success(t("common.saved")); reload(); } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <Card>
      <DataTable loading={loading} rows={data} columns={[
        { key: "s", header: t("col.shift"), render: (r) => <div><p>{r.assignment.template ? name(r.assignment.template) : t("shifts.custom")}</p><p className="text-xs text-ink-500">{dateTime(r.assignment.startAt)}</p></div> },
        { key: "f", header: t("shifts.from_employee"), render: (r) => r.assignment.employee.fullName },
        { key: "to", header: t("shifts.swap_with"), render: (r) => r.toEmployee.fullName },
        { key: "r", header: t("common.reason"), render: (r) => <span className="text-xs">{r.reason ?? "—"}</span> },
        { key: "c", header: t("col.date"), render: (r) => dateTime(r.createdAt) },
        { key: "st", header: t("col.status"), render: (r) => <StatusBadge status={r.status} /> },
        { key: "a", header: "", align: "end", render: (r) => r.status === "PENDING" && can("shifts.approve") && (r.requestedById !== user.id || user.roleKey === "owner") ? <div className="flex justify-end gap-1"><Button size="sm" variant="success" icon={<Check className="h-4 w-4" />} onClick={() => decide(r.id, true)}>{t("common.approve")}</Button><Button size="sm" variant="ghost" icon={<X className="h-4 w-4" />} onClick={() => decide(r.id, false)}>{t("common.reject")}</Button></div> : null },
      ]} />
    </Card>
  );
}
