"use client";
import { useState } from "react";
import { useApp } from "@/lib/client/app-context";
import { useApi, useDebounced } from "@/lib/client/hooks";
import { qs } from "@/lib/client/api";
import { Input } from "@/components/ui";

export type MedLite = { id: string; name: string; nameAr: string | null; sku: string; strength: string | null; purchasePrice: string | null; sellingPrice: string; stock?: number };

/** Inline medicine search; calls onPick then clears. */
export function MedicinePicker({ onPick, placeholder }: { onPick: (m: MedLite) => void; placeholder?: string }) {
  const { t, name, money } = useApp();
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 250);
  const { data } = useApi<{ rows: MedLite[] }>(dq.trim() ? `/api/medicines${qs({ q: dq.trim(), pageSize: 10 })}` : null, [dq]);
  return (
    <div className="relative">
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder ?? t("medicines.search")} aria-label={placeholder ?? t("medicines.search")}
        onKeyDown={(e) => { if (e.key === "Enter" && data?.rows.length === 1) { e.preventDefault(); onPick(data.rows[0]); setQ(""); } }} />
      {q && data && (
        <ul className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-ink-200 bg-white py-1 shadow-pop">
          {data.rows.length === 0 && <li className="px-3 py-2 text-sm text-ink-500">{t("common.no_data")}</li>}
          {data.rows.map((m) => (
            <li key={m.id}><button type="button" className="flex w-full items-center justify-between gap-2 px-3 py-2 text-start text-sm hover:bg-ink-50" onClick={() => { onPick(m); setQ(""); }}>
              <span><span className="font-medium">{name(m)}</span> <span className="text-xs text-ink-500">{m.strength} · <span dir="ltr">{m.sku}</span></span></span>
              <span className="text-xs text-ink-500">{m.purchasePrice !== null ? money(m.purchasePrice) : ""} · {t("col.saleable")}: {m.stock ?? "—"}</span>
            </button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
