"use client";
import { ResponsiveContainer, AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, PieChart, Pie, Cell, Legend } from "recharts";
import { useApp } from "@/lib/client/app-context";
import { EmptyState } from "./feedback";

// Validated categorical order (reference palette, light mode); single-series charts use the brand emerald.
export const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
export const BRAND = "#047857";
const AXIS = { fontSize: 11, fill: "#6b7775" };

function TooltipBox({ active, payload, label, fmt, labelFmt }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string; fmt: (v: number) => string; labelFmt?: (l: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-ink-200 bg-white px-3 py-2 text-xs shadow-pop">
      {label !== undefined && <p className="mb-1 font-medium text-ink-900">{labelFmt ? labelFmt(String(label)) : label}</p>}
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-2 text-ink-700"><span className="h-2 w-2 rounded-full" style={{ background: p.color }} />{p.name}: <span className="font-medium tabular-nums text-ink-900">{fmt(p.value)}</span></p>
      ))}
    </div>
  );
}

export function TrendChart({ data, x, series, height = 240, money = true, xFmt }: { data: Record<string, unknown>[]; x: string; series: { key: string; label: string; color?: string }[]; height?: number; money?: boolean; xFmt?: (v: string) => string }) {
  const { money: m, num } = useApp();
  if (!data?.length) return <EmptyState />;
  const fmt = (v: number) => (money ? m(v) : num(v));
  return (
    <div dir="ltr" style={{ height }}>
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            {series.map((s, i) => (
              <linearGradient key={s.key} id={`g-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color ?? (series.length === 1 ? BRAND : SERIES[i])} stopOpacity={0.18} />
                <stop offset="100%" stopColor={s.color ?? (series.length === 1 ? BRAND : SERIES[i])} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid stroke="#eef0f0" vertical={false} />
          <XAxis dataKey={x} tick={AXIS} tickLine={false} axisLine={{ stroke: "#dfe3e2" }} tickFormatter={xFmt} minTickGap={24} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={56} tickFormatter={(v) => num(v)} />
          <Tooltip content={<TooltipBox fmt={fmt} labelFmt={xFmt} />} cursor={{ stroke: "#98a3a1", strokeDasharray: "3 3" }} />
          {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />}
          {series.map((s, i) => (
            <Area key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={s.color ?? (series.length === 1 ? BRAND : SERIES[i])} strokeWidth={2} fill={`url(#g-${s.key})`} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function BarsChart({ data, x, y, label, height = 240, money = true, horizontal = false, color = BRAND }: { data: Record<string, unknown>[]; x: string; y: string; label: string; height?: number; money?: boolean; horizontal?: boolean; color?: string }) {
  const { money: m, num } = useApp();
  if (!data?.length) return <EmptyState />;
  const fmt = (v: number) => (money ? m(v) : num(v));
  return (
    <div dir="ltr" style={{ height }}>
      <ResponsiveContainer>
        <BarChart data={data} layout={horizontal ? "vertical" : "horizontal"} margin={{ top: 8, right: 12, left: 0, bottom: 0 }} barCategoryGap={horizontal ? 6 : "20%"}>
          <CartesianGrid stroke="#eef0f0" vertical={horizontal} horizontal={!horizontal} />
          {horizontal ? (
            <>
              <XAxis type="number" tick={AXIS} tickLine={false} axisLine={false} tickFormatter={(v) => num(v)} />
              <YAxis type="category" dataKey={x} tick={AXIS} tickLine={false} axisLine={false} width={120} />
            </>
          ) : (
            <>
              <XAxis dataKey={x} tick={AXIS} tickLine={false} axisLine={{ stroke: "#dfe3e2" }} />
              <YAxis tick={AXIS} tickLine={false} axisLine={false} width={56} tickFormatter={(v) => num(v)} />
            </>
          )}
          <Tooltip content={<TooltipBox fmt={fmt} />} cursor={{ fill: "#f7f8f8" }} />
          <Bar dataKey={y} name={label} fill={color} radius={horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function DonutChart({ data, height = 240, money = true }: { data: { name: string; value: number }[]; height?: number; money?: boolean }) {
  const { money: m, num } = useApp();
  const items = data.filter((d) => d.value > 0);
  if (!items.length) return <EmptyState />;
  const total = items.reduce((a, b) => a + b.value, 0);
  const fmt = (v: number) => (money ? m(v) : num(v));
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div dir="ltr" style={{ height, width: height }} className="shrink-0">
        <ResponsiveContainer>
          <PieChart>
            <Pie data={items} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="92%" paddingAngle={1.5} stroke="#fff" strokeWidth={2}>
              {items.map((_, i) => <Cell key={i} fill={SERIES[i % SERIES.length]} />)}
            </Pie>
            <Tooltip content={<TooltipBox fmt={fmt} />} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="w-full space-y-2 text-sm">
        {items.map((d, i) => (
          <li key={d.name} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-ink-700"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES[i % SERIES.length] }} />{d.name}</span>
            <span className="tabular-nums text-ink-900">{fmt(d.value)} <span className="text-xs text-ink-500">({num((d.value / total) * 100, 0)}%)</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}
