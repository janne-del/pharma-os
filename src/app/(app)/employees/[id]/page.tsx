"use client";
import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Pencil, UserCog } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { Button, Card, CardHeader, CardBody, PageHeader, KV, Stat, Tabs, DataTable, StatusBadge, Skeleton } from "@/components/ui";
import { EmployeeForm } from "@/components/forms/employee-form";

type E = Record<string, unknown> & { id: string; code: string; fullName: string; jobTitle: string; status: string; hireDate: string; baseSalary: string | null; salaryPeriod: string | null; notes: string | null;
  defaultShift: { name: string; nameAr: string | null; startTime: string; endTime: string } | null; branch: { name: string } | null;
  user: { id: string; username: string; status: string; lastLoginAt: string | null; role: { name: string; nameAr: string } } | null;
  attendance: { id: string; date: string; status: string; checkIn: string | null; checkOut: string | null; workedMinutes: number; lateMinutes: number; earlyLeaveMinutes: number }[];
  shifts: { id: string; date: string; startAt: string; endAt: string; status: string; template: { name: string; nameAr: string | null } | null }[];
  payrolls: { id: string; number: string; periodStart: string; periodEnd: string; netPay: string; status: string }[] | null;
  performance: { salesTotal: string; salesCount: number; returns: number; adjustments: number; workedHours: string; lateMinutes: number; attendanceDays: number } | null };

export default function EmployeeDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { t, money, num, date, dateTime, name, can } = useApp();
  const { data: e, reload } = useApi<E>(`/api/employees/${id}`);
  const [tab, setTab] = useState<"attendance" | "shifts" | "payroll">("attendance");
  const [edit, setEdit] = useState(false);
  if (!e) return <Skeleton className="h-96" />;
  const time = (v: string | null) => (v ? new Date(v).toTimeString().slice(0, 5) : "—");
  return (
    <div>
      <PageHeader back={<Link href="/employees" className="mb-2 inline-block text-xs text-ink-500 hover:text-ink-800">← {t("nav.employees")}</Link>}
        title={<span className="flex items-center gap-3">{e.fullName} <StatusBadge status={e.status} /></span>} subtitle={`${e.code} · ${e.jobTitle}`}
        actions={<>
          {can("users.manage") && <Button variant="secondary" icon={<UserCog className="h-4 w-4" />} onClick={() => router.push(e.user ? `/settings?tab=users&user=${e.user.id}` : `/settings?tab=users&newFor=${e.id}`)}>{e.user ? t("employees.manage_account") : t("employees.create_account")}</Button>}
          {can("employees.edit") && <Button icon={<Pencil className="h-4 w-4" />} onClick={() => setEdit(true)}>{t("common.edit")}</Button>}
        </>} />
      {e.performance && (
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat label={t("employees.sales_30d")} value={money(e.performance.salesTotal)} sub={t("employees.invoices_n", { n: e.performance.salesCount })} />
          <Stat label={t("employees.hours_30d")} value={e.performance.workedHours} sub={t("employees.days_n", { n: e.performance.attendanceDays })} tone="blue" />
          <Stat label={t("col.late_minutes")} value={num(e.performance.lateMinutes)} tone="amber" />
          <Stat label={t("employees.returns_adjustments")} value={`${num(e.performance.returns)} / ${num(e.performance.adjustments)}`} tone="gray" />
        </div>
      )}
      <div className="grid gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader title={t("employees.profile")} />
          <CardBody>
            <KV cols={1} items={[
              [t("col.phone"), <span key="p" dir="ltr">{(e.phone as string) ?? "—"}</span>], [t("col.email"), e.email as string], [t("col.address"), e.address as string],
              [t("col.hire_date"), date(e.hireDate, true)], [t("employees.default_shift"), e.defaultShift ? `${name(e.defaultShift)} ${e.defaultShift.startTime}–${e.defaultShift.endTime}` : "—"],
              [t("employees.emergency_contact"), e.emergencyContact as string],
              ...(e.baseSalary !== null ? [[t("col.base_salary"), `${money(e.baseSalary)} / ${t(`period.${e.salaryPeriod}`)}`] as [string, string]] : []),
              [t("employees.account"), e.user ? `@${e.user.username} · ${name(e.user.role)} · ${t(`status.${e.user.status}`)}` : t("employees.no_account")],
              [t("employees.last_login"), e.user?.lastLoginAt ? dateTime(e.user.lastLoginAt) : "—"],
              ...(e.notes ? [[t("employees.restricted_notes"), e.notes] as [string, string]] : []),
            ]} />
          </CardBody>
        </Card>
        <Card className="xl:col-span-2">
          <div className="px-4 pt-2"><Tabs value={tab} onChange={setTab} tabs={[{ key: "attendance", label: t("nav.attendance") }, { key: "shifts", label: t("nav.shifts") }, ...(e.payrolls ? [{ key: "payroll" as const, label: t("nav.payroll") }] : [])]} /></div>
          {tab === "attendance" && <DataTable dense rows={e.attendance} columns={[
            { key: "d", header: t("col.date"), render: (r) => date(r.date, true) }, { key: "s", header: t("col.status"), render: (r) => <StatusBadge status={r.status} /> },
            { key: "i", header: t("col.check_in"), render: (r) => time(r.checkIn) }, { key: "o", header: t("col.check_out"), render: (r) => time(r.checkOut) },
            { key: "h", header: t("col.hours"), align: "end", render: (r) => (r.workedMinutes / 60).toFixed(2) }, { key: "l", header: t("col.late_minutes"), align: "end", render: (r) => r.lateMinutes || "—" },
          ]} />}
          {tab === "shifts" && <DataTable dense rows={e.shifts} columns={[
            { key: "d", header: t("col.date"), render: (r) => date(r.date, true) }, { key: "t", header: t("col.shift"), render: (r) => (r.template ? name(r.template) : t("shifts.custom")) },
            { key: "s", header: t("col.start"), render: (r) => dateTime(r.startAt) }, { key: "e", header: t("col.end"), render: (r) => dateTime(r.endAt) }, { key: "st", header: t("col.status"), render: (r) => <StatusBadge status={r.status} /> },
          ]} />}
          {tab === "payroll" && e.payrolls && <DataTable dense rows={e.payrolls} onRowClick={(r) => router.push(`/payroll/${r.id}`)} columns={[
            { key: "n", header: t("col.number"), render: (r) => r.number }, { key: "p", header: t("payroll.period"), render: (r) => `${date(r.periodStart, true)} – ${date(r.periodEnd, true)}` },
            { key: "net", header: t("col.net_pay"), align: "end", render: (r) => money(r.netPay) }, { key: "s", header: t("col.status"), render: (r) => <StatusBadge status={r.status} /> },
          ]} />}
        </Card>
      </div>
      {edit && <EmployeeForm initial={e} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); reload(); }} />}
    </div>
  );
}
