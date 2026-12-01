"use client";
import { useState } from "react";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { api } from "@/lib/client/api";
import { Button, Dialog, Input, useToast, Spinner } from "@/components/ui";

type Cat = { id: string; name: string; nameAr: string; isActive: boolean; _count: { medicines: number } };
export function CategoriesDialog({ onClose }: { onClose: () => void }) {
  const { t, errorText, num } = useApp();
  const toast = useToast();
  const { data, loading, reload } = useApi<Cat[]>("/api/categories");
  const [n, setN] = useState({ name: "", nameAr: "" });
  const [edit, setEdit] = useState<Record<string, { name: string; nameAr: string }>>({});
  const save = async (fn: () => Promise<unknown>) => {
    try { await fn(); toast.success(t("common.saved")); reload(); } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <Dialog open onClose={onClose} title={t("medicines.categories")} size="lg">
      {loading ? <Spinner /> : (
        <table className="w-full text-sm">
          <thead><tr className="text-xs text-ink-500"><th className="py-2 text-start">{t("col.name")}</th><th className="text-start">{t("col.name_ar")}</th><th className="text-end">{t("nav.medicines")}</th><th /></tr></thead>
          <tbody className="divide-y divide-ink-100">
            {data?.map((c) => {
              const e = edit[c.id];
              return (
                <tr key={c.id}>
                  <td className="py-2 pe-2">{e ? <Input value={e.name} onChange={(x) => setEdit({ ...edit, [c.id]: { ...e, name: x.target.value } })} /> : c.name}</td>
                  <td className="pe-2">{e ? <Input value={e.nameAr} onChange={(x) => setEdit({ ...edit, [c.id]: { ...e, nameAr: x.target.value } })} /> : c.nameAr}</td>
                  <td className="text-end tabular-nums">{num(c._count.medicines)}</td>
                  <td className="text-end">{e ? <Button size="sm" onClick={() => save(() => api(`/api/categories/${c.id}`, { method: "PATCH", body: { ...e, isActive: true } })).then(() => setEdit({ ...edit, [c.id]: undefined as never }))}>{t("common.save")}</Button> : <Button size="sm" variant="ghost" onClick={() => setEdit({ ...edit, [c.id]: { name: c.name, nameAr: c.nameAr } })}>{t("common.edit")}</Button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-ink-100 pt-4">
        <Input className="w-40" placeholder={t("col.name")} value={n.name} onChange={(e) => setN({ ...n, name: e.target.value })} aria-label={t("col.name")} />
        <Input className="w-40" placeholder={t("col.name_ar")} value={n.nameAr} onChange={(e) => setN({ ...n, nameAr: e.target.value })} aria-label={t("col.name_ar")} />
        <Button disabled={!n.name || !n.nameAr} onClick={() => save(() => api("/api/categories", { body: n })).then(() => setN({ name: "", nameAr: "" }))}>{t("common.add")}</Button>
      </div>
    </Dialog>
  );
}
