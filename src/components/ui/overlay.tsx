"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";
import { X, CheckCircle2, AlertTriangle, Info, XCircle, ShieldCheck } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { Button } from "./button";
import { Field, Input, Textarea } from "./form";

function useEsc(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", h);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
}

export function Dialog({ open, onClose, title, children, footer, size = "md" }: { open: boolean; onClose: () => void; title: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; size?: "sm" | "md" | "lg" | "xl" }) {
  const { t } = useApp();
  useEsc(open, onClose);
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-ink-950/40 backdrop-blur-[1px]" onClick={onClose} />
      <div className={clsx("relative flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-pop animate-in sm:rounded-2xl", { sm: "sm:max-w-md", md: "sm:max-w-lg", lg: "sm:max-w-3xl", xl: "sm:max-w-5xl" }[size])}>
        <div className="flex items-center justify-between gap-4 border-b border-ink-100 px-5 py-4">
          <h2 className="text-base font-semibold text-ink-950">{title}</h2>
          <button onClick={onClose} aria-label={t("common.close")} className="rounded-lg p-1.5 text-ink-500 hover:bg-ink-100"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-ink-100 bg-ink-50/50 px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Drawer({ open, onClose, title, children, footer, width = "md" }: { open: boolean; onClose: () => void; title: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; width?: "md" | "lg" | "xl" }) {
  const { t } = useApp();
  useEsc(open, onClose);
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[55]" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-ink-950/30" onClick={onClose} />
      <div className={clsx("absolute inset-y-0 end-0 flex w-full flex-col bg-white shadow-pop animate-in", { md: "sm:max-w-lg", lg: "sm:max-w-2xl", xl: "sm:max-w-4xl" }[width])}>
        <div className="flex items-center justify-between gap-4 border-b border-ink-100 px-5 py-4">
          <h2 className="text-base font-semibold text-ink-950">{title}</h2>
          <button onClick={onClose} aria-label={t("common.close")} className="rounded-lg p-1.5 text-ink-500 hover:bg-ink-100"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-ink-100 px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

// ─── Toasts ───
type Toast = { id: number; tone: "success" | "error" | "info" | "warning"; text: string };
const ToastCtx = createContext<(tone: Toast["tone"], text: string) => void>(() => {});
export function useToast() {
  const push = useContext(ToastCtx);
  return { success: (t: string) => push("success", t), error: (t: string) => push("error", t), info: (t: string) => push("info", t), warning: (t: string) => push("warning", t) };
}

// ─── Confirm & approval prompts ───
type ConfirmOpts = { title: string; message?: React.ReactNode; confirmText?: string; danger?: boolean; requireReason?: boolean; reasonLabel?: string };
type ApproverOpts = { title?: string; message?: React.ReactNode };
type PromptState =
  | { kind: "confirm"; opts: ConfirmOpts; resolve: (v: { reason: string } | null) => void }
  | { kind: "approver"; opts: ApproverOpts; resolve: (v: { username: string; password: string } | null) => void }
  | null;
const PromptCtx = createContext<{ confirm: (o: ConfirmOpts) => Promise<{ reason: string } | null>; approver: (o?: ApproverOpts) => Promise<{ username: string; password: string } | null> } | null>(null);
export function useConfirm() {
  return useContext(PromptCtx)!.confirm;
}
/** Supervisor override: asks for a different authorised user's credentials. Server verifies them. */
export function useApprover() {
  return useContext(PromptCtx)!.approver;
}

export function OverlayProvider({ children }: { children: React.ReactNode }) {
  const { t } = useApp();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);
  const push = useCallback((tone: Toast["tone"], text: string) => {
    const id = ++seq.current;
    setToasts((x) => [...x.slice(-4), { id, tone, text }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), tone === "error" ? 7000 : 4000);
  }, []);
  const [prompt, setPrompt] = useState<PromptState>(null);
  const [reason, setReason] = useState("");
  const [creds, setCreds] = useState({ username: "", password: "" });
  const confirm = useCallback((opts: ConfirmOpts) => new Promise<{ reason: string } | null>((resolve) => { setReason(""); setPrompt({ kind: "confirm", opts, resolve }); }), []);
  const approver = useCallback((opts: ApproverOpts = {}) => new Promise<{ username: string; password: string } | null>((resolve) => { setCreds({ username: "", password: "" }); setPrompt({ kind: "approver", opts, resolve }); }), []);
  const close = (v: unknown) => {
    if (prompt) (prompt.resolve as (x: unknown) => void)(v);
    setPrompt(null);
  };
  const icons = { success: <CheckCircle2 className="h-4 w-4 text-emerald-600" />, error: <XCircle className="h-4 w-4 text-red-600" />, info: <Info className="h-4 w-4 text-sky-600" />, warning: <AlertTriangle className="h-4 w-4 text-amber-600" /> };
  return (
    <ToastCtx.Provider value={push}>
      <PromptCtx.Provider value={{ confirm, approver }}>
        {children}
        <div className="pointer-events-none fixed bottom-4 end-4 z-[80] flex w-[min(92vw,380px)] flex-col gap-2" aria-live="polite">
          {toasts.map((x) => (
            <div key={x.id} className="pointer-events-auto flex items-start gap-2.5 rounded-xl border border-ink-200 bg-white px-4 py-3 text-sm text-ink-800 shadow-pop animate-in">
              <span className="mt-0.5">{icons[x.tone]}</span>
              <span className="flex-1">{x.text}</span>
            </div>
          ))}
        </div>
        {prompt?.kind === "confirm" && (
          <Dialog open onClose={() => close(null)} title={prompt.opts.title} size="sm"
            footer={<><Button variant="secondary" onClick={() => close(null)}>{t("common.cancel")}</Button><Button variant={prompt.opts.danger ? "danger" : "primary"} disabled={prompt.opts.requireReason && reason.trim().length < 3} onClick={() => close({ reason: reason.trim() })}>{prompt.opts.confirmText ?? t("common.confirm")}</Button></>}>
            {prompt.opts.message && <div className="text-sm text-ink-600">{prompt.opts.message}</div>}
            {prompt.opts.requireReason && (
              <Field label={prompt.opts.reasonLabel ?? t("common.reason")} required className="mt-4">
                <Textarea autoFocus value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
              </Field>
            )}
          </Dialog>
        )}
        {prompt?.kind === "approver" && (
          <Dialog open onClose={() => close(null)} title={<span className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-brand-700" />{prompt.opts.title ?? t("approval.title")}</span>} size="sm"
            footer={<><Button variant="secondary" onClick={() => close(null)}>{t("common.cancel")}</Button><Button disabled={!creds.username || !creds.password} onClick={() => close(creds)}>{t("approval.approve")}</Button></>}>
            <form onSubmit={(e) => { e.preventDefault(); if (creds.username && creds.password) close(creds); }} className="space-y-4">
              <p className="text-sm text-ink-600">{prompt.opts.message ?? t("approval.message")}</p>
              <Field label={t("auth.username")}><Input autoFocus autoComplete="off" value={creds.username} onChange={(e) => setCreds({ ...creds, username: e.target.value })} /></Field>
              <Field label={t("auth.password")}><Input type="password" autoComplete="off" value={creds.password} onChange={(e) => setCreds({ ...creds, password: e.target.value })} /></Field>
              <button type="submit" className="hidden" />
            </form>
          </Dialog>
        )}
      </PromptCtx.Provider>
    </ToastCtx.Provider>
  );
}
