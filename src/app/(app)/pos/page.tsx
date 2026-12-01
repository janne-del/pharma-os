"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Barcode, Minus, Plus, Trash2, PauseCircle, PlayCircle, XCircle, CreditCard, Banknote, Smartphone, Printer, UserPlus, ScanLine, AlertTriangle, CheckCircle2, Wallet } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useApi, useDebounced } from "@/lib/client/hooks";
import { api, ApiError, qs } from "@/lib/client/api";
import { Button, Badge, Card, Dialog, Field, Input, Select, Alert, useToast, useConfirm, useApprover, EmptyState, Spinner } from "@/components/ui";

type Batch = { id: string; batchNumber: string; expiryDate: string; quantityAvailable: number };
type Med = { id: string; sku: string; barcode: string | null; name: string; nameAr: string | null; genericName: string | null; strength: string | null; dosageForm: string | null; unit: string; sellingPrice: string; requiresPrescription: boolean; category: { name: string; nameAr: string }; stock: number; batches: Batch[]; exactMatch: boolean };
type Line = { medicine: Med; quantity: number; discount: number; batchId: string | null; prescriptionRef: string };
type Pay = { method: string; amount: string; reference: string };
type Customer = { id: string; name: string; phone: string | null };

const STORAGE = "pos-cart-v1";
const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
const r2 = (n: number) => Math.round(n * 100) / 100;

export default function POSPage() {
  const { t, money, name, date, can, user, customersEnabled, num } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const approverPrompt = useApprover();
  const searchRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 200);
  const [catId, setCatId] = useState("");
  const [results, setResults] = useState<Med[]>([]);
  const [searching, setSearching] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [discountReason, setDiscountReason] = useState("");
  const [payOpen, setPayOpen] = useState(false);
  const [heldOpen, setHeldOpen] = useState(false);
  const [custOpen, setCustOpen] = useState(false);
  const [done, setDone] = useState<{ id: string; invoiceNumber: string; total: string; changeDue: string } | null>(null);
  const lookups = useApi<{ categories: { id: string; name: string; nameAr: string }[]; paymentMethods: string[]; registers: { id: string; name: string }[] }>("/api/lookups");
  const session = useApi<{ session: { id: string; number: string; register: { name: string } }; expected: string } | null>("/api/cash/sessions/current");

  // Restore cart after refresh.
  useEffect(() => {
    try {
      const s = sessionStorage.getItem(STORAGE);
      if (s) {
        const v = JSON.parse(s);
        setLines(v.lines ?? []);
        setCustomer(v.customer ?? null);
      }
    } catch {}
  }, []);
  useEffect(() => {
    try { sessionStorage.setItem(STORAGE, JSON.stringify({ lines, customer })); } catch {}
  }, [lines, customer]);

  // Search.
  useEffect(() => {
    if (!dq.trim() && !catId) return setResults([]);
    const ctrl = new AbortController();
    setSearching(true);
    api<Med[]>(`/api/medicines/search${qs({ q: dq.trim(), categoryId: catId })}`, { signal: ctrl.signal })
      .then(setResults)
      .catch(() => {})
      .finally(() => setSearching(false));
    return () => ctrl.abort();
  }, [dq, catId]);

  // Keyboard shortcuts.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "F2") { e.preventDefault(); searchRef.current?.focus(); }
      if (e.key === "F9" && lines.length) { e.preventDefault(); setPayOpen(true); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [lines.length]);

  const inCart = useCallback((id: string) => lines.filter((l) => l.medicine.id === id).reduce((a, l) => a + l.quantity, 0), [lines]);

  const add = useCallback((m: Med, qty = 1) => {
    if (m.stock <= 0) return toast.error(t("pos.out_of_stock", { name: name(m) }));
    setLines((ls) => {
      const i = ls.findIndex((l) => l.medicine.id === m.id && !l.batchId);
      const have = ls.filter((l) => l.medicine.id === m.id).reduce((a, l) => a + l.quantity, 0);
      if (have + qty > m.stock) {
        toast.warning(t("pos.stock_limit", { n: m.stock }));
        return ls;
      }
      if (i >= 0) return ls.map((l, k) => (k === i ? { ...l, quantity: l.quantity + qty, medicine: m } : l));
      return [...ls, { medicine: m, quantity: qty, discount: 0, batchId: null, prescriptionRef: "" }];
    });
  }, [name, t, toast]);

  // Barcode scanners type the code then press Enter.
  const onSearchKey = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") setQ("");
    if (e.key !== "Enter") return;
    e.preventDefault();
    const code = q.trim();
    if (!code) return;
    try {
      const r = await api<Med[]>(`/api/medicines/search${qs({ q: code })}`);
      const exact = r.filter((m) => m.exactMatch);
      if (exact.length === 1) {
        add(exact[0]);
        setQ("");
      } else if (r.length === 1) {
        add(r[0]);
        setQ("");
      } else if (r.length === 0) toast.error(t("pos.not_found", { code }));
      else setResults(r);
    } catch (err) {
      toast.error(t("errors.server_error"));
    }
  };

  const update = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  const remove = (i: number) => setLines((ls) => ls.filter((_, k) => k !== i));

  const totals = useMemo(() => {
    const gross = lines.reduce((a, l) => a + Number(l.medicine.sellingPrice) * l.quantity, 0);
    const disc = lines.reduce((a, l) => a + (Number(l.discount) || 0), 0);
    return { gross: r2(gross), discount: r2(disc), total: r2(gross - disc), units: lines.reduce((a, l) => a + l.quantity, 0) };
  }, [lines]);
  const discountPct = totals.gross ? (totals.discount / totals.gross) * 100 : 0;
  const overLimit = discountPct > user.maxDiscountPercent + 1e-9 && !can("sales.discount_override");
  const rxMissing = lines.some((l) => l.medicine.requiresPrescription && !l.prescriptionRef.trim());

  const clear = async () => {
    if (lines.length && !(await confirm({ title: t("pos.cancel_cart"), message: t("pos.cancel_cart_msg"), danger: true }))) return;
    setLines([]);
    setCustomer(null);
    setDiscountReason("");
  };

  const hold = async () => {
    const label = customer?.name ?? `${t("pos.cart")} ${new Date().toLocaleTimeString()}`;
    try {
      await api("/api/held-carts", { body: { label, payload: { items: lines.map((l) => ({ ...l, medicine: { id: l.medicine.id } })), customerId: customer?.id ?? null } } });
      setLines([]);
      setCustomer(null);
      toast.success(t("pos.held"));
    } catch (e) {
      toast.error(t(`errors.${(e as ApiError).code}`));
    }
  };

  const needsSession = !session.loading && !session.data;

  return (
    <div className="-mx-4 -my-6 flex min-h-[calc(100vh-56px)] flex-col sm:-mx-6 lg:flex-row">
      {/* Product side */}
      <section className="flex min-w-0 flex-1 flex-col border-ink-200 p-4 sm:p-6 lg:border-e">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h1 className="text-lg font-semibold text-ink-950">{t("nav.pos")}</h1>
          <div className="flex items-center gap-2">
            {session.data ? (
              <Badge tone="green" dot>{session.data.session.register.name} · {session.data.session.number}</Badge>
            ) : !session.loading ? (
              <Link href="/cash-registers"><Badge tone="amber" dot>{t("pos.no_session")}</Badge></Link>
            ) : null}
            {can("sales.hold") && <Button variant="secondary" size="sm" icon={<PlayCircle className="h-4 w-4" />} onClick={() => setHeldOpen(true)}>{t("pos.held_carts")}</Button>}
          </div>
        </div>
        {needsSession && <div className="mb-3"><Alert tone="amber" title={t("pos.no_session")}>{t("pos.no_session_hint")} <Link href="/cash-registers" className="font-semibold underline">{t("pos.open_register")}</Link></Alert></div>}
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <ScanLine className="pointer-events-none absolute start-3 top-1/2 h-5 w-5 -translate-y-1/2 text-brand-700" />
            <input data-testid="pos-search" ref={searchRef} autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onSearchKey} placeholder={t("pos.search_placeholder")} aria-label={t("pos.search_placeholder")}
              className="h-12 w-full rounded-xl border border-ink-200 bg-white ps-11 pe-20 text-base shadow-sm focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20" />
            <kbd className="absolute end-3 top-1/2 -translate-y-1/2 rounded border border-ink-200 bg-ink-50 px-1.5 py-0.5 text-[10px] text-ink-500">F2</kbd>
          </div>
          <Select value={catId} onChange={(e) => setCatId(e.target.value)} className="h-12 sm:w-48" aria-label={t("col.category")}>
            <option value="">{t("pos.all_categories")}</option>
            {lookups.data?.categories.map((c) => <option key={c.id} value={c.id}>{name(c)}</option>)}
          </Select>
        </div>
        <div className="mt-4 flex-1 overflow-y-auto">
          {searching && !results.length ? (
            <div className="flex justify-center py-10"><Spinner /></div>
          ) : results.length === 0 ? (
            <EmptyState icon={<Barcode className="h-5 w-5" />} title={q || catId ? t("pos.no_results") : t("pos.start_hint")} description={!q && !catId ? t("pos.start_desc") : undefined} />
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 2xl:grid-cols-3">
              {results.map((m) => {
                const left = m.stock - inCart(m.id);
                return (
                  <button key={m.id} onClick={() => add(m)} disabled={left <= 0}
                    className="group flex flex-col rounded-xl border border-ink-200 bg-white p-3 text-start shadow-sm transition hover:border-brand-400 hover:shadow disabled:cursor-not-allowed disabled:opacity-50">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-ink-900">{name(m)}</p>
                        <p className="truncate text-xs text-ink-500">{[m.genericName, m.strength, m.dosageForm].filter(Boolean).join(" · ")}</p>
                      </div>
                      <span className="shrink-0 font-semibold tabular-nums text-brand-800">{money(m.sellingPrice)}</span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <Badge tone={left <= 0 ? "red" : left <= 5 ? "amber" : "green"}>{t("pos.in_stock")}: {num(left)}</Badge>
                      {m.requiresPrescription && <Badge tone="violet">Rx</Badge>}
                      {m.batches[0] && <span className="text-[11px] text-ink-400">{t("pos.next_expiry")}: {date(m.batches[0].expiryDate, true)}</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Cart side */}
      <aside className="flex w-full flex-col bg-white lg:w-[440px] xl:w-[480px]">
        <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
          <h2 className="font-semibold text-ink-900">{t("pos.cart")} <span className="text-sm font-normal text-ink-500">({num(totals.units)})</span></h2>
          <div className="flex items-center gap-1">
            {customersEnabled && can("customers.view") && (
              <Button variant="ghost" size="sm" icon={<UserPlus className="h-4 w-4" />} onClick={() => setCustOpen(true)}>{customer ? customer.name : t("pos.customer")}</Button>
            )}
          </div>
        </div>
        <div className="flex-1 space-y-2 overflow-y-auto p-3">
          {lines.length === 0 && <EmptyState title={t("pos.empty_cart")} description={t("pos.empty_cart_desc")} />}
          {lines.map((l, i) => {
            const m = l.medicine;
            const lineGross = Number(m.sellingPrice) * l.quantity;
            return (
              <div key={`${m.id}-${i}`} data-testid="cart-line" className="rounded-xl border border-ink-200 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink-900">{name(m)} {m.requiresPrescription && <Badge tone="violet" className="ms-1">Rx</Badge>}</p>
                    <p className="truncate text-xs text-ink-500">{[m.strength, m.dosageForm].filter(Boolean).join(" · ")} · {money(m.sellingPrice)}</p>
                  </div>
                  <button onClick={() => remove(i)} className="rounded-md p-1 text-ink-400 hover:bg-red-50 hover:text-red-600" aria-label={t("common.remove")}><Trash2 className="h-4 w-4" /></button>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <div className="flex items-center rounded-lg border border-ink-200">
                    <button className="p-1.5 text-ink-600 hover:bg-ink-50 disabled:opacity-40" disabled={l.quantity <= 1} onClick={() => update(i, { quantity: l.quantity - 1 })} aria-label={t("pos.decrease")}><Minus className="h-3.5 w-3.5" /></button>
                    <input type="number" min={1} value={l.quantity} onChange={(e) => {
                      const v = Math.max(1, Math.floor(Number(e.target.value) || 1));
                      const max = l.batchId ? m.batches.find((b) => b.id === l.batchId)?.quantityAvailable ?? m.stock : m.stock - (inCart(m.id) - l.quantity);
                      update(i, { quantity: Math.min(v, max) });
                    }} className="h-8 w-14 border-x border-ink-200 text-center text-sm tabular-nums focus:outline-none" aria-label={t("col.quantity")} />
                    <button className="p-1.5 text-ink-600 hover:bg-ink-50 disabled:opacity-40" disabled={inCart(m.id) >= (l.batchId ? m.batches.find((b) => b.id === l.batchId)?.quantityAvailable ?? 0 : m.stock)} onClick={() => update(i, { quantity: l.quantity + 1 })} aria-label={t("pos.increase")}><Plus className="h-3.5 w-3.5" /></button>
                  </div>
                  <select value={l.batchId ?? ""} onChange={(e) => update(i, { batchId: e.target.value || null })} className="h-8 min-w-0 flex-1 rounded-lg border border-ink-200 bg-white px-2 text-xs" aria-label={t("col.batch")}>
                    <option value="">{t("pos.auto_fefo")}</option>
                    {m.batches.map((b) => <option key={b.id} value={b.id}>{b.batchNumber} · {date(b.expiryDate, true)} · {b.quantityAvailable}</option>)}
                  </select>
                  <span className="ms-auto text-sm font-semibold tabular-nums">{money(lineGross - (Number(l.discount) || 0))}</span>
                </div>
                {(can("sales.discount") || m.requiresPrescription) && (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {can("sales.discount") && (
                      <label className="flex items-center gap-1.5 text-xs text-ink-500">{t("pos.discount")}
                        <input type="number" min={0} max={lineGross} step="0.01" value={l.discount || ""} placeholder="0.00" onChange={(e) => update(i, { discount: Math.min(lineGross, Math.max(0, Number(e.target.value) || 0)) })} className="h-7 w-full rounded-md border border-ink-200 px-2 text-xs tabular-nums" />
                      </label>
                    )}
                    {m.requiresPrescription && (
                      <input value={l.prescriptionRef} onChange={(e) => update(i, { prescriptionRef: e.target.value })} placeholder={t("pos.rx_ref")} aria-label={t("pos.rx_ref")} className={clsx("h-7 rounded-md border px-2 text-xs", !l.prescriptionRef.trim() ? "border-violet-300 bg-violet-50/50" : "border-ink-200")} />
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="space-y-2 border-t border-ink-200 bg-ink-50/40 p-4">
          <div className="flex justify-between text-sm text-ink-600"><span>{t("pos.subtotal")}</span><span className="tabular-nums">{money(totals.gross)}</span></div>
          {totals.discount > 0 && (
            <>
              <div className="flex justify-between text-sm text-ink-600"><span>{t("pos.discount")} ({num(discountPct, 1)}%)</span><span className="tabular-nums text-red-700">-{money(totals.discount)}</span></div>
              <input value={discountReason} onChange={(e) => setDiscountReason(e.target.value)} placeholder={t("pos.discount_reason")} aria-label={t("pos.discount_reason")} className="h-8 w-full rounded-md border border-ink-200 bg-white px-2 text-xs" />
              {overLimit && <p className="flex items-center gap-1 text-xs text-amber-700"><AlertTriangle className="h-3.5 w-3.5" />{t("pos.discount_over_limit", { max: user.maxDiscountPercent })}</p>}
            </>
          )}
          <div className="flex items-end justify-between pt-1"><span className="text-sm font-medium text-ink-700">{t("pos.total")}</span><span className="text-2xl font-bold tabular-nums text-ink-950">{money(totals.total)}</span></div>
          {rxMissing && <p className="text-xs text-violet-700">{t("pos.rx_missing")}</p>}
          <div className="grid grid-cols-3 gap-2 pt-1">
            <Button variant="secondary" size="sm" icon={<XCircle className="h-4 w-4" />} onClick={clear} disabled={!lines.length}>{t("common.cancel")}</Button>
            <Button variant="secondary" size="sm" icon={<PauseCircle className="h-4 w-4" />} onClick={hold} disabled={!lines.length || !can("sales.hold")}>{t("pos.hold")}</Button>
            <Button size="sm" icon={<Wallet className="h-4 w-4" />} onClick={() => setPayOpen(true)} disabled={!lines.length || rxMissing}>{t("pos.pay")} <kbd className="text-[10px] opacity-70">F9</kbd></Button>
          </div>
        </div>
      </aside>

      {payOpen && (
        <PaymentDialog
          total={totals.total}
          methods={lookups.data?.paymentMethods ?? ["CASH"]}
          onClose={() => setPayOpen(false)}
          submit={async (payments, key) => {
            const body = {
              clientRequestId: key,
              customerId: customer?.id ?? null,
              discountReason: discountReason || null,
              items: lines.map((l) => ({ medicineId: l.medicine.id, quantity: l.quantity, discount: r2(Number(l.discount) || 0), batchId: l.batchId, prescriptionRef: l.prescriptionRef || null })),
              payments: payments.map((p) => ({ method: p.method, amount: Number(p.amount), reference: p.reference || null })),
            };
            let approver = null;
            for (let attempt = 0; attempt < 3; attempt++) {
              try {
                const sale = await api<{ id: string; invoiceNumber: string; total: string; changeDue: string }>("/api/sales", { body: { ...body, approver } });
                setDone(sale);
                setLines([]);
                setCustomer(null);
                setDiscountReason("");
                setPayOpen(false);
                session.reload();
                return true;
              } catch (e) {
                if (e instanceof ApiError && ["approval_required", "approval_invalid", "approval_insufficient", "approval_self"].includes(e.code)) {
                  if (e.code !== "approval_required") toast.error(t(`errors.${e.code}`));
                  approver = await approverPrompt({ message: t("pos.discount_approval_msg") });
                  if (!approver) return false;
                  continue;
                }
                throw e;
              }
            }
            return false;
          }}
        />
      )}
      {done && (
        <Dialog open onClose={() => { setDone(null); searchRef.current?.focus(); }} title={<span className="flex items-center gap-2 text-emerald-700"><CheckCircle2 className="h-5 w-5" />{t("pos.sale_complete")}</span>} size="sm"
          footer={<>
            <Button variant="secondary" icon={<Printer className="h-4 w-4" />} onClick={() => window.open(`/print/invoice/${done.id}?format=a4`, "_blank")}>{t("pos.print_a4")}</Button>
            <Button icon={<Printer className="h-4 w-4" />} onClick={() => window.open(`/print/invoice/${done.id}`, "_blank")}>{t("pos.print_receipt")}</Button>
          </>}>
          <div className="space-y-2 text-center">
            <p className="text-sm text-ink-500">{t("col.invoice")} <span data-testid="pos-invoice" className="font-mono font-semibold text-ink-900">{done.invoiceNumber}</span></p>
            <p className="text-3xl font-bold tabular-nums">{money(done.total)}</p>
            {Number(done.changeDue) > 0 && <p className="rounded-lg bg-amber-50 py-2 text-lg font-semibold text-amber-900">{t("pos.change_due")}: {money(done.changeDue)}</p>}
          </div>
        </Dialog>
      )}
      {heldOpen && <HeldCarts onClose={() => setHeldOpen(false)} onResume={async (payload) => {
        // Prices and stock are re-read from the server; held carts never freeze old prices.
        const ids = payload.items.map((x) => (x.medicine as { id: string }).id);
        const meds = new Map((await api<Med[]>(`/api/medicines/search${qs({ ids: ids.join(",") })}`)).map((m) => [m.id, m]));
        const restored: Line[] = [];
        payload.items.forEach((x) => { const m = meds.get((x.medicine as { id: string }).id); if (m && m.stock > 0) restored.push({ medicine: m, quantity: Math.min(Number(x.quantity) || 1, m.stock), discount: Number(x.discount) || 0, batchId: null, prescriptionRef: String(x.prescriptionRef ?? "") }); });
        setLines(restored);
        if (restored.length < payload.items.length) toast.warning(t("pos.held_partial"));
      }} />}
      {custOpen && <CustomerPicker onClose={() => setCustOpen(false)} onPick={(c) => { setCustomer(c); setCustOpen(false); }} current={customer} />}
    </div>
  );
}

function PaymentDialog({ total, methods, onClose, submit }: { total: number; methods: string[]; onClose: () => void; submit: (p: Pay[], key: string) => Promise<boolean> }) {
  const { t, money, errorText } = useApp();
  const toast = useToast();
  const [pays, setPays] = useState<Pay[]>([{ method: methods.includes("CASH") ? "CASH" : methods[0], amount: total.toFixed(2), reference: "" }]);
  const [busy, setBusy] = useState(false);
  // One idempotency key per checkout attempt: retries/double clicks reuse it, so the server creates at most one sale.
  const key = useRef(newKey());
  const paid = r2(pays.reduce((a, p) => a + (Number(p.amount) || 0), 0));
  const cash = r2(pays.filter((p) => p.method === "CASH").reduce((a, p) => a + (Number(p.amount) || 0), 0));
  const change = r2(paid - total);
  const valid = paid >= total && change <= cash && pays.every((p) => Number(p.amount) > 0);
  const icons: Record<string, React.ReactNode> = { CASH: <Banknote className="h-4 w-4" />, CARD: <CreditCard className="h-4 w-4" />, WALLET: <Smartphone className="h-4 w-4" /> };
  const quick = [total, Math.ceil(total / 10) * 10, Math.ceil(total / 50) * 50, Math.ceil(total / 100) * 100, Math.ceil(total / 200) * 200].filter((v, i, a) => a.indexOf(v) === i).slice(0, 4);
  const go = async () => {
    if (!valid || busy) return;
    setBusy(true);
    try {
      await submit(pays, key.current);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={busy ? () => {} : onClose} title={t("pos.payment")} size="md"
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>{t("common.cancel")}</Button><Button data-testid="pos-complete" size="lg" loading={busy} disabled={!valid} onClick={go}>{t("pos.complete_sale")}</Button></>}>
      <div className="mb-4 rounded-xl bg-brand-50 p-4 text-center">
        <p className="text-xs text-brand-800">{t("pos.amount_due")}</p>
        <p className="text-3xl font-bold tabular-nums text-brand-900">{money(total)}</p>
      </div>
      <div className="space-y-3">
        {pays.map((p, i) => (
          <div key={i} className="rounded-xl border border-ink-200 p-3">
            <div className="mb-2 flex flex-wrap gap-1.5">
              {methods.map((m) => (
                <button key={m} onClick={() => setPays(pays.map((x, k) => (k === i ? { ...x, method: m } : x)))} className={clsx("inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium", p.method === m ? "border-brand-600 bg-brand-700 text-white" : "border-ink-200 text-ink-700 hover:bg-ink-50")}>{icons[m]}{t(`status.${m}`)}</button>
              ))}
              {pays.length > 1 && <button onClick={() => setPays(pays.filter((_, k) => k !== i))} className="ms-auto rounded-md p-1 text-ink-400 hover:text-red-600" aria-label={t("common.remove")}><Trash2 className="h-4 w-4" /></button>}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Input type="number" step="0.01" min={0} value={p.amount} onChange={(e) => setPays(pays.map((x, k) => (k === i ? { ...x, amount: e.target.value } : x)))} aria-label={t("col.amount")} className="text-lg font-semibold tabular-nums" onKeyDown={(e) => e.key === "Enter" && go()} />
              {p.method !== "CASH" ? <Input value={p.reference} onChange={(e) => setPays(pays.map((x, k) => (k === i ? { ...x, reference: e.target.value } : x)))} placeholder={t("pos.reference")} aria-label={t("pos.reference")} /> : (
                <div className="flex flex-wrap gap-1">{quick.map((v) => <button key={v} onClick={() => setPays(pays.map((x, k) => (k === i ? { ...x, amount: v.toFixed(2) } : x)))} className="rounded-md border border-ink-200 px-2 py-1 text-xs tabular-nums hover:bg-ink-50">{v}</button>)}</div>
              )}
            </div>
          </div>
        ))}
        {pays.length < 4 && methods.length > 1 && (
          <Button variant="ghost" size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setPays([...pays, { method: methods.find((m) => !pays.some((p) => p.method === m)) ?? methods[0], amount: Math.max(0, r2(total - paid)).toFixed(2), reference: "" }])}>{t("pos.split_payment")}</Button>
        )}
      </div>
      <div className="mt-4 space-y-1 rounded-lg bg-ink-50 p-3 text-sm">
        <div className="flex justify-between"><span>{t("pos.paid")}</span><span className="tabular-nums">{money(paid)}</span></div>
        {paid < total && <div className="flex justify-between text-red-700"><span>{t("pos.remaining")}</span><span className="tabular-nums">{money(total - paid)}</span></div>}
        {change > 0 && <div className={clsx("flex justify-between font-semibold", change > cash ? "text-red-700" : "text-amber-800")}><span>{t("pos.change_due")}</span><span className="tabular-nums">{money(change)}</span></div>}
        {change > cash && <p className="text-xs text-red-700">{t("errors.change_exceeds_cash")}</p>}
      </div>
    </Dialog>
  );
}

function HeldCarts({ onClose, onResume }: { onClose: () => void; onResume: (p: { items: Record<string, unknown>[]; customerId?: string | null }) => Promise<void> }) {
  const { t, dateTime } = useApp();
  const { data, loading, reload } = useApi<{ id: string; label: string; createdAt: string; payload: { items: Record<string, unknown>[] } }[]>("/api/held-carts");
  return (
    <Dialog open onClose={onClose} title={t("pos.held_carts")}>
      {loading ? <Spinner /> : !data?.length ? <EmptyState /> : (
        <ul className="divide-y divide-ink-100">
          {data.map((h) => (
            <li key={h.id} className="flex items-center justify-between gap-3 py-2.5">
              <div><p className="text-sm font-medium">{h.label}</p><p className="text-xs text-ink-500">{dateTime(h.createdAt)} · {h.payload.items.length} {t("pos.items")}</p></div>
              <div className="flex gap-1.5">
                <Button size="sm" onClick={async () => { await onResume(h.payload); await api(`/api/held-carts/${h.id}`, { method: "DELETE" }); onClose(); }}>{t("pos.resume")}</Button>
                <Button size="sm" variant="ghost" onClick={async () => { await api(`/api/held-carts/${h.id}`, { method: "DELETE" }); reload(); }} aria-label={t("common.delete")}><Trash2 className="h-4 w-4" /></Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

function CustomerPicker({ onClose, onPick, current }: { onClose: () => void; onPick: (c: Customer | null) => void; current: Customer | null }) {
  const { t, can, errorText } = useApp();
  const toast = useToast();
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 250);
  const { data } = useApi<{ rows: Customer[] }>(dq ? `/api/customers${qs({ q: dq, pageSize: 10 })}` : null, [dq]);
  const [nc, setNc] = useState({ name: "", phone: "" });
  const create = async () => {
    try {
      const c = await api<Customer>("/api/customers", { body: nc });
      onPick(c);
    } catch (e) {
      toast.error(errorText(e));
    }
  };
  return (
    <Dialog open onClose={onClose} title={t("pos.customer")}>
      <div className="space-y-4">
        {current && <Button variant="secondary" size="sm" onClick={() => onPick(null)}>{t("pos.remove_customer")}</Button>}
        <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("pos.customer_search")} aria-label={t("pos.customer_search")} />
        <ul className="divide-y divide-ink-100">
          {data?.rows.map((c) => (
            <li key={c.id}><button className="flex w-full justify-between px-1 py-2 text-start text-sm hover:bg-ink-50" onClick={() => onPick(c)}><span>{c.name}</span><span className="text-ink-500" dir="ltr">{c.phone}</span></button></li>
          ))}
        </ul>
        {can("customers.create") && (
          <div className="space-y-2 rounded-lg border border-dashed border-ink-200 p-3">
            <p className="text-xs font-medium text-ink-600">{t("pos.new_customer")}</p>
            <div className="grid grid-cols-2 gap-2">
              <Input value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} placeholder={t("col.name")} aria-label={t("col.name")} />
              <Input value={nc.phone} onChange={(e) => setNc({ ...nc, phone: e.target.value })} placeholder={t("col.phone")} aria-label={t("col.phone")} dir="ltr" />
            </div>
            <Button size="sm" disabled={!nc.name.trim()} onClick={create}>{t("common.add")}</Button>
          </div>
        )}
      </div>
    </Dialog>
  );
}
