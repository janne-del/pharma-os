"use client";
import clsx from "clsx";
import { useApp } from "@/lib/client/app-context";

const tones = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  red: "bg-red-50 text-red-700 ring-red-600/20",
  amber: "bg-amber-50 text-amber-800 ring-amber-600/25",
  blue: "bg-sky-50 text-sky-700 ring-sky-600/20",
  gray: "bg-ink-100 text-ink-700 ring-ink-500/20",
  violet: "bg-violet-50 text-violet-700 ring-violet-600/20",
};
export type Tone = keyof typeof tones;

export function Badge({ tone = "gray", children, className, dot }: { tone?: Tone; children: React.ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={clsx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", tones[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

const STATUS_TONE: Record<string, Tone> = {
  ACTIVE: "green", COMPLETED: "green", APPROVED: "green", APPLIED: "green", PAID: "green", RECEIVED: "green", CONFIRMED: "green", PRESENT: "green", REVIEWED: "green", SUCCESS: "green", OPEN: "blue",
  DRAFT: "gray", INACTIVE: "gray", ARCHIVED: "gray", CANCELLED: "gray", DEPLETED: "gray", SCHEDULED: "blue", SENT: "blue", DISPATCHED: "blue", ON_LEAVE: "blue", RUNNING: "blue",
  PENDING: "amber", PENDING_APPROVAL: "amber", PARTIALLY_RECEIVED: "amber", PARTIALLY_RETURNED: "amber", LATE: "amber", QUARANTINED: "amber", CLOSED: "amber", HALF_DAY: "amber", LOCKED: "amber", SUSPENDED: "amber",
  VOIDED: "red", REJECTED: "red", EXPIRED: "red", DAMAGED: "red", RECALLED: "red", ABSENT: "red", RETURNED: "violet", FAILED: "red", TERMINATED: "red",
  LOW: "gray", NORMAL: "blue", HIGH: "amber", CRITICAL: "red",
};

export function StatusBadge({ status, className }: { status: string | null | undefined; className?: string }) {
  const { t } = useApp();
  if (!status) return null;
  return <Badge tone={STATUS_TONE[status] ?? "gray"} dot className={className}>{t(`status.${status}`)}</Badge>;
}
