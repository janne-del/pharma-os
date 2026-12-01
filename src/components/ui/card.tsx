import clsx from "clsx";

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={clsx("rounded-xl border border-ink-200/80 bg-white shadow-card", className)} {...rest}>{children}</div>;
}

export function CardHeader({ title, subtitle, actions, className }: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return (
    <div className={clsx("flex flex-wrap items-start justify-between gap-3 border-b border-ink-100 px-5 py-3.5", className)}>
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-ink-900">{title}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-ink-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function CardBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={clsx("p-5", className)}>{children}</div>;
}

export function PageHeader({ title, subtitle, actions, back }: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode; back?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back}
        <h1 className="text-xl font-semibold tracking-tight text-ink-950 sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const tones = {
  brand: "bg-brand-50 text-brand-700",
  blue: "bg-sky-50 text-sky-700",
  amber: "bg-amber-50 text-amber-700",
  red: "bg-red-50 text-red-700",
  gray: "bg-ink-100 text-ink-600",
  violet: "bg-violet-50 text-violet-700",
};

export function Stat({ label, value, sub, icon, tone = "brand", trend }: { label: React.ReactNode; value: React.ReactNode; sub?: React.ReactNode; icon?: React.ReactNode; tone?: keyof typeof tones; trend?: { value: string; positive: boolean } | null }) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-ink-500">{label}</p>
          <p className="mt-1.5 break-words text-lg font-semibold leading-tight tabular-nums text-ink-950 sm:text-xl">{value}</p>
        </div>
        {icon && <div className={clsx("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", tones[tone])}>{icon}</div>}
      </div>
      {(sub || trend) && (
        <div className="mt-2 flex items-center gap-2 text-xs text-ink-500">
          {trend && <span className={clsx("rounded px-1.5 py-0.5 font-medium tabular-nums", trend.positive ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700")} dir="ltr">{trend.positive ? "▲" : "▼"} {trend.value}</span>}
          {sub}
        </div>
      )}
    </Card>
  );
}

export function KV({ items, cols = 2 }: { items: [React.ReactNode, React.ReactNode][]; cols?: 1 | 2 | 3 }) {
  return (
    <dl className={clsx("grid gap-x-6 gap-y-3", { 1: "grid-cols-1", 2: "grid-cols-1 sm:grid-cols-2", 3: "grid-cols-1 sm:grid-cols-3" }[cols])}>
      {items.map(([k, v], i) => (
        <div key={i} className="min-w-0">
          <dt className="text-xs text-ink-500">{k}</dt>
          <dd className="mt-0.5 break-words text-sm font-medium text-ink-900">{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
