"use client";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { qs } from "./api";
import { useApi, useDebounced } from "./hooks";
import type { Sort } from "@/components/ui/table";

export type Paged<T> = { rows: T[]; total: number; page: number; pageSize: number; pages: number } & Record<string, unknown>;

/** State for a server-paginated, sortable, filterable list. Initial filters can come from the URL. */
export function useList<T>(base: string, opts: { sort?: Sort; filters?: Record<string, string>; pageSize?: number } = {}) {
  const sp = useSearchParams();
  const initial = useMemo(() => {
    const f: Record<string, string> = { ...(opts.filters ?? {}) };
    sp.forEach((v, k) => { if (k !== "tab") f[k] = v; });
    return f;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [filters, setFiltersState] = useState<Record<string, string>>(initial);
  const [q, setQ] = useState(initial.q ?? "");
  const dq = useDebounced(q, 300);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(opts.pageSize ?? 25);
  const [sort, setSort] = useState<Sort | undefined>(opts.sort);
  const query = { ...filters, q: dq, page, pageSize, sort: sort?.sort, dir: sort?.dir };
  const url = `${base}${qs(query)}`;
  const exportUrl = `${base}${qs({ ...filters, q: dq, sort: sort?.sort, dir: sort?.dir })}`;
  const res = useApi<Paged<T>>(url);
  return {
    ...res,
    rows: res.data?.rows,
    q, setQ: (v: string) => { setQ(v); setPage(1); },
    filters, setFilter: (k: string, v: string) => { setFiltersState((f) => ({ ...f, [k]: v })); setPage(1); },
    setFilters: (f: Record<string, string>) => { setFiltersState((x) => ({ ...x, ...f })); setPage(1); },
    page, setPage, pageSize, setPageSize: (n: number) => { setPageSize(n); setPage(1); },
    sort, setSort,
    exportUrl,
    pagination: res.data ? { page: res.data.page, pages: res.data.pages, total: res.data.total, onPage: setPage, pageSize, onPageSize: (n: number) => { setPageSize(n); setPage(1); } } : null,
  };
}
